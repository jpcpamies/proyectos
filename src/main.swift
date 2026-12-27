// Proyectos — one place to see every project and how each one is doing.
//
// The whole interface is a local web app (src/web) shown in a WKWebView. This file is
// the native shell around it:
// - window and menus;
// - the bridge the web app calls (`webkit.messageHandlers.native.postMessage({cmd, …})`):
//   saved settings (JSON in Application Support), folder picking, reading each project's
//   data file, cloning a GitHub repository the user names;
// - Claude: the app never talks to Anthropic itself and never sees credentials. It runs
//   the Claude Code command (`claude -p`) that the user has installed and signed in to,
//   read-only inside a project folder, and streams its answer back to the web app.
//
// A project is a folder. Its data is a `datos.json` in the format of the skill
// `progreso-del-proyecto`: either a file that already lives in the folder (read as it is),
// or one Claude writes from the project plan when the user asks, kept in Application Support.
// Nothing is ever written inside a project folder.
//
// Updates: Sparkle (Contents/Frameworks) reads the feed named in Info.plist at launch and
// once a day, shows the new version and replaces the app. Off in snapshots and with --state.
//
// Development helpers:
//   Proyectos --snapshot out.png [--delay 2.5] [--eval "js"] [--state file.json] [--size 1240x820] [--appearance dark]
// loads the app, optionally runs some JavaScript, prints window.__out, writes a PNG and quits.
//   PROYECTOS_CLAUDE_BIN=/path/to/fake-claude   uses that executable instead of the real one.
import AppKit
import Sparkle
import WebKit

// MARK: - Paths and arguments

let fm = FileManager.default
let home = fm.homeDirectoryForCurrentUser.path

func argument(_ name: String) -> String? {
    let args = CommandLine.arguments
    guard let i = args.firstIndex(of: name), i + 1 < args.count else { return nil }
    return args[i + 1]
}

let supportDir: URL = {
    let dir = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Proyectos")
    try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
}()

/// Settings: the list of projects and how the app was left. One small JSON file.
let stateURL: URL = argument("--state").map { URL(fileURLWithPath: $0) } ?? supportDir.appendingPathComponent("ajustes.json")

/// The data Claude wrote for each project that has no data file of its own. One JSON file per project.
let dataDir: URL = {
    let dir = stateURL.deletingLastPathComponent().appendingPathComponent(argument("--state") == nil ? "datos" : "datos-" + stateURL.deletingPathExtension().lastPathComponent)
    try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
}()

/// Copies of the GitHub repositories added by address.
let reposDir: URL = {
    let dir = supportDir.appendingPathComponent("repos")
    try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
}()

/// Claude runs here when it is not reading a project, away from any project instructions.
let workDir: URL = {
    let dir = supportDir.appendingPathComponent("trabajo")
    try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
}()

let webDir = Bundle.main.resourceURL!.appendingPathComponent("web")

func expand(_ path: String) -> String {
    if path == "~" { return home }
    if path.hasPrefix("~/") { return home + String(path.dropFirst(1)) }
    return path
}

func standard(_ path: String) -> String { URL(fileURLWithPath: expand(path)).standardizedFileURL.path }

// MARK: - Projects

/// The projects as saved by the web app: id → folder.
func savedProjects() -> [(id: String, folder: String)] {
    guard let data = try? Data(contentsOf: stateURL),
          let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let list = json["projects"] as? [[String: Any]] else { return [] }
    return list.compactMap { p in
        guard let id = p["id"] as? String, let folder = p["folder"] as? String, !folder.isEmpty else { return nil }
        return (id, standard(folder))
    }
}

func isProjectFolder(_ path: String) -> Bool {
    let p = standard(path)
    return savedProjects().contains { $0.folder == p }
}

func validId(_ id: String) -> Bool { id.range(of: "^[A-Za-z0-9_-]{1,80}$", options: .regularExpression) != nil }

/// Where a project may keep its own data file, in the order they are looked for.
let dataFileNames = ["datos.json", "dashboard/datos.json", ".proyectos/datos.json"]
/// What tells the app that a folder has a plan Claude can read.
let planFileNames = ["PROJECT_PLAN.md", "docs/PROJECT_PLAN.md", "PLAN.md", "ROADMAP.md", "TODO.md"]

func ownDataFile(in folder: String) -> URL? {
    for name in dataFileNames {
        let url = URL(fileURLWithPath: folder).appendingPathComponent(name)
        if fm.fileExists(atPath: url.path) { return url }
    }
    return nil
}

func readText(_ url: URL, cap: Int = 2_000_000) -> String? {
    guard let handle = try? FileHandle(forReadingFrom: url) else { return nil }
    defer { try? handle.close() }
    let data = handle.readData(ofLength: cap)
    return String(data: data, encoding: .utf8) ?? String(decoding: data, as: UTF8.self)
}

func mtime(_ url: URL) -> Double {
    (((try? fm.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0) * 1000
}

/// The data of one project: its own file when the folder has one, otherwise what Claude wrote last time.
func loadData(id: String, folder: String) -> [String: Any] {
    var isDir: ObjCBool = false
    let there = fm.fileExists(atPath: folder, isDirectory: &isDir) && isDir.boolValue
    var out: [String: Any] = ["folderMissing": !there]
    if there {
        out["hasPlan"] = planFileNames.contains { fm.fileExists(atPath: folder + "/" + $0) }
        out["isGit"] = fm.fileExists(atPath: folder + "/.git")
        if let own = ownDataFile(in: folder), let text = readText(own) {
            out["json"] = text; out["source"] = "folder"; out["path"] = own.path; out["mtime"] = mtime(own)
            return out
        }
    }
    let cached = dataDir.appendingPathComponent(id + ".json")
    if validId(id), let text = readText(cached) {
        out["json"] = text; out["source"] = "claude"; out["path"] = cached.path; out["mtime"] = mtime(cached)
    }
    return out
}

// MARK: - Commands run for the user (git, claude)

/// A GUI app starts with a bare PATH. The user's shell knows where `claude`, `node` and `git` live.
let shellPath: String = {
    let fallback = ["\(home)/.npm-global/bin", "\(home)/.local/bin", "\(home)/.claude/local", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"].joined(separator: ":")
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/bin/zsh")
    p.arguments = ["-ilc", "printf '\\n__PATH__%s__END__\\n' \"$PATH\""]
    let out = Pipe()
    p.standardOutput = out
    p.standardError = FileHandle.nullDevice
    p.standardInput = FileHandle.nullDevice
    do { try p.run() } catch { return fallback }
    let deadline = Date().addingTimeInterval(4)
    while p.isRunning && Date() < deadline { usleep(30_000) }
    if p.isRunning { p.terminate(); return fallback }
    let text = String(decoding: out.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
    if let a = text.range(of: "__PATH__"), let b = text.range(of: "__END__", range: a.upperBound..<text.endIndex) {
        let found = String(text[a.upperBound..<b.lowerBound])
        if !found.isEmpty { return found + ":" + fallback }
    }
    return fallback
}()

func locate(_ tool: String) -> String? {
    for dir in shellPath.split(separator: ":") {
        let candidate = String(dir) + "/" + tool
        if fm.isExecutableFile(atPath: candidate) { return candidate }
    }
    return nil
}

func locateClaude() -> String? {
    if let forced = ProcessInfo.processInfo.environment["PROYECTOS_CLAUDE_BIN"], fm.isExecutableFile(atPath: forced) { return forced }
    return locate("claude")
}

func claudeEnvironment() -> [String: String] {
    var env = ProcessInfo.processInfo.environment
    env["PATH"] = shellPath
    // The app uses the user's subscription login, never an API key that happens to be around.
    env.removeValue(forKey: "ANTHROPIC_API_KEY")
    env.removeValue(forKey: "CLAUDECODE")
    return env
}

/// Runs a short command and returns what it printed. Arguments go as a list: nothing is read by a shell.
func run(_ bin: String, _ args: [String], cwd: URL, env: [String: String], timeout: TimeInterval = 20) -> (code: Int32, out: String)? {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: bin)
    p.arguments = args
    p.environment = env
    p.currentDirectoryURL = cwd
    let out = Pipe()
    p.standardOutput = out
    p.standardError = out
    p.standardInput = FileHandle.nullDevice
    do { try p.run() } catch { return nil }
    let deadline = Date().addingTimeInterval(timeout)
    DispatchQueue.global().async { while p.isRunning && Date() < deadline { usleep(50_000) }; if p.isRunning { p.terminate() } }
    let data = out.fileHandleForReading.readDataToEndOfFile()
    p.waitUntilExit()
    return (p.terminationStatus, String(decoding: data, as: UTF8.self))
}

func runClaude(_ args: [String], timeout: TimeInterval = 20) -> (code: Int32, out: String)? {
    guard let bin = locateClaude() else { return nil }
    return run(bin, args, cwd: workDir, env: claudeEnvironment(), timeout: timeout)
}

/// Git never stops to ask for a password here: it works with what the user already set up, or fails.
func runGit(_ args: [String], cwd: URL, timeout: TimeInterval = 120) -> (code: Int32, out: String)? {
    guard let bin = locate("git") else { return nil }
    var env = ProcessInfo.processInfo.environment
    env["PATH"] = shellPath
    env["GIT_TERMINAL_PROMPT"] = "0"
    return run(bin, args, cwd: cwd, env: env, timeout: timeout)
}

/// «https://github.com/owner/name» → (owner, name). Nothing else is accepted.
func githubRepo(_ address: String) -> (owner: String, name: String)? {
    let pattern = "^https://github\\.com/([A-Za-z0-9][A-Za-z0-9-]{0,38})/([A-Za-z0-9._-]{1,100}?)(\\.git)?/?$"
    guard let re = try? NSRegularExpression(pattern: pattern),
          let m = re.firstMatch(in: address, range: NSRange(address.startIndex..., in: address)),
          let a = Range(m.range(at: 1), in: address), let b = Range(m.range(at: 2), in: address) else { return nil }
    let name = String(address[b])
    if name == "." || name == ".." { return nil }
    return (String(address[a]), name)
}

/// Signing in, out of sight: Claude Code's own `auth login`, started by the app. It opens the
/// browser, waits there for the user and stores the session itself. The app never sees it:
/// it only learns whether the command ended well.
final class ClaudeLogin {
    private let process = Process()
    private let input = Pipe()   // kept open: the command waits on it while the browser works
    private var output = Data()
    private(set) var cancelled = false

    func start(done: @escaping ([String: Any]) -> Void) {
        guard let bin = locateClaude() else { done(["ok": false, "error": "no-cli"]); return }
        process.executableURL = URL(fileURLWithPath: bin)
        process.arguments = ["auth", "login"]
        process.environment = claudeEnvironment()
        process.currentDirectoryURL = workDir
        let out = Pipe()
        process.standardOutput = out
        process.standardError = out
        process.standardInput = input
        out.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if !data.isEmpty { DispatchQueue.main.async { self?.output.append(data) } }
        }
        process.terminationHandler = { [weak self] p in
            DispatchQueue.main.async {
                out.fileHandleForReading.readabilityHandler = nil
                guard let self = self else { return }
                if self.cancelled { done(["ok": false, "error": "cancelled"]); return }
                // What the command said, without the sign-in address.
                let said = String(decoding: self.output, as: UTF8.self).split(separator: "\n").filter { !$0.contains("http") }.suffix(3).joined(separator: " ")
                done(["ok": p.terminationStatus == 0, "error": p.terminationStatus == 0 ? "" : "failed", "detail": String(said.prefix(300))])
            }
        }
        do { try process.run() } catch { done(["ok": false, "error": "failed", "detail": error.localizedDescription]); return }
        // Nobody signs in after ten minutes: let go of the command.
        DispatchQueue.main.asyncAfter(deadline: .now() + 600) { [weak self] in self?.cancel() }
    }

    func cancel() {
        guard process.isRunning else { return }
        cancelled = true
        process.terminate()
    }
}

/// Invisible band along the top edge that behaves like the title bar the window hides:
/// drag to move the window (to another screen too), double-click to zoom or minimise as the
/// user set in System Settings. It leaves a gap for the page's sidebar button.
final class TitleStrip: NSView {
    static let height: CGFloat = 30
    /// Where the page draws the button that folds the sidebar, beside the traffic lights.
    static let gap: ClosedRange<CGFloat> = 80...118

    override var mouseDownCanMoveWindow: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func hitTest(_ point: NSPoint) -> NSView? {
        guard let inside = superview.map({ convert(point, from: $0) }), bounds.contains(inside) else { return nil }
        return TitleStrip.gap.contains(inside.x) ? nil : self
    }

    override func mouseDown(with event: NSEvent) {
        guard let window = window else { return }
        if event.clickCount == 2 {
            switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") ?? "Maximize" {
            case "Minimize": window.performMiniaturize(nil)
            case "None": break
            default: window.performZoom(nil)
            }
            return
        }
        window.performDrag(with: event)
    }
}

/// One question to Claude. Text arrives in pieces through `onText`; `done` gets the whole answer.
/// With `folder`, Claude works inside that project and may only read it (Read, Glob, Grep);
/// without it, Claude has no tools at all.
final class ClaudeRun {
    let id: String
    private let process = Process()
    private var buffer = Data()
    private var streamed = ""
    private var final: [String: Any]?
    private var errText = ""
    private var finished = false
    private let lock = NSLock()

    init(id: String) { self.id = id }

    func start(prompt: String, system: String, model: String, folder: String?, onText: @escaping (String) -> Void, done: @escaping ([String: Any]) -> Void) {
        guard let bin = locateClaude() else { done(["ok": false, "error": "no-cli"]); return }
        process.executableURL = URL(fileURLWithPath: bin)
        process.arguments = ["-p", "--model", model, "--safe-mode", "--strict-mcp-config", "--tools", folder == nil ? "" : "Read,Glob,Grep", "--no-session-persistence",
                             "--system-prompt", system, "--output-format", "stream-json", "--verbose", "--include-partial-messages"]
        process.environment = claudeEnvironment()
        process.currentDirectoryURL = folder.map { URL(fileURLWithPath: $0) } ?? workDir
        let stdin = Pipe(), stdout = Pipe(), stderr = Pipe()
        process.standardInput = stdin
        process.standardOutput = stdout
        process.standardError = stderr

        stdout.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            guard let self, !data.isEmpty else { return }
            self.lock.lock()
            self.buffer.append(data)
            var lines: [Data] = []
            while let nl = self.buffer.firstIndex(of: 0x0A) {
                lines.append(self.buffer.subdata(in: self.buffer.startIndex..<nl))
                self.buffer.removeSubrange(self.buffer.startIndex...nl)
            }
            self.lock.unlock()
            for line in lines { self.handle(line: line, onText: onText) }
        }
        stderr.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            guard let self, !data.isEmpty else { return }
            self.lock.lock(); self.errText += String(decoding: data, as: UTF8.self); self.lock.unlock()
        }
        process.terminationHandler = { [weak self] p in
            guard let self else { return }
            stdout.fileHandleForReading.readabilityHandler = nil
            stderr.fileHandleForReading.readabilityHandler = nil
            let rest = stdout.fileHandleForReading.readDataToEndOfFile()
            self.lock.lock(); self.buffer.append(rest); let tail = self.buffer; self.buffer = Data(); self.lock.unlock()
            for line in tail.split(separator: 0x0A) { self.handle(line: Data(line), onText: onText) }
            self.lock.lock()
            let already = self.finished; self.finished = true
            let final = self.final, streamed = self.streamed, err = self.errText
            self.lock.unlock()
            if already { return }
            var reply: [String: Any]
            if let final {
                let text = (final["result"] as? String) ?? streamed
                let isError = (final["is_error"] as? Bool) ?? false
                reply = ["ok": !isError, "text": isError ? "" : text]
                if isError { reply["error"] = classify(text) ; reply["detail"] = text }
            } else if p.terminationReason == .uncaughtSignal {
                reply = ["ok": false, "error": "cancelled"]
            } else {
                let detail = err.isEmpty ? streamed : err
                reply = ["ok": false, "error": classify(detail), "detail": String(detail.suffix(600))]
            }
            DispatchQueue.main.async { done(reply) }
        }
        do { try process.run() } catch {
            lock.lock(); finished = true; lock.unlock()
            done(["ok": false, "error": "no-cli", "detail": error.localizedDescription]); return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            stdin.fileHandleForWriting.write(prompt.data(using: .utf8) ?? Data())
            try? stdin.fileHandleForWriting.close()
        }
        // No answer should take this long: stop it rather than leave it hanging.
        DispatchQueue.global().asyncAfter(deadline: .now() + 420) { [weak self] in self?.cancel() }
    }

    private func handle(line: Data, onText: @escaping (String) -> Void) {
        guard !line.isEmpty, let obj = try? JSONSerialization.jsonObject(with: line) as? [String: Any], let type = obj["type"] as? String else { return }
        if type == "stream_event", let event = obj["event"] as? [String: Any], let delta = event["delta"] as? [String: Any],
           delta["type"] as? String == "text_delta", let text = delta["text"] as? String {
            lock.lock(); streamed += text; let all = streamed; lock.unlock()
            DispatchQueue.main.async { onText(all) }
        } else if type == "result" {
            lock.lock(); final = obj; lock.unlock()
        }
    }

    func cancel() { if process.isRunning { process.interrupt(); DispatchQueue.global().asyncAfter(deadline: .now() + 1.5) { if self.process.isRunning { self.process.terminate() } } } }
}

/// Turns the CLI's error text into the few cases the web app explains to the user.
func classify(_ text: String) -> String {
    let t = text.lowercased()
    if t.contains("authenticate") || t.contains("auth login") || t.contains("not logged in") || t.contains("/login") || t.contains("oauth") || t.contains("sign in") { return "login" }
    if t.contains("usage limit") || t.contains("rate limit") || t.contains("limit reached") { return "limit" }
    if t.contains("model") && (t.contains("not found") || t.contains("not available") || t.contains("invalid")) { return "model" }
    return "failed"
}

// MARK: - App

final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var runs: [String: ClaudeRun] = [:]
    private var login: ClaudeLogin?
    /// What the build on disk is made of, as last seen. A newer one is taken in without closing the app.
    private var build: [String: String] = [:]
    private var buildSeen = ""
    /// Sparkle: looks for a newer version, shows its own window and replaces the app. Off in snapshots and demos.
    private var updater: SPUStandardUpdaterController?

    /// Once the app runs from somewhere else the installer disk is no longer needed, and while it
    /// stays mounted macOS lists the copy inside it as a second app. Sparkle's own mounts are hidden.
    private func ejectInstallerDisk() {
        let own = Bundle.main.bundleURL.resolvingSymlinksInPath().path
        let name = Bundle.main.bundleURL.lastPathComponent
        guard let id = Bundle.main.bundleIdentifier else { return }
        DispatchQueue.global(qos: .utility).async {
            let volumes = FileManager.default.mountedVolumeURLs(includingResourceValuesForKeys: [.volumeIsReadOnlyKey], options: [.skipHiddenVolumes]) ?? []
            for volume in volumes where volume.path.hasPrefix("/Volumes/") && !own.hasPrefix(volume.path + "/") {
                guard (try? volume.resourceValues(forKeys: [.volumeIsReadOnlyKey]))?.volumeIsReadOnly == true,
                      Bundle(url: volume.appendingPathComponent(name))?.bundleIdentifier == id else { continue }
                try? NSWorkspace.shared.unmountAndEjectDevice(at: volume)
            }
        }
    }

    func applicationDidFinishLaunching(_ n: Notification) {
        buildMenu()
        if argument("--snapshot") == nil { ejectInstallerDisk() }

        let config = WKWebViewConfiguration()
        // Claude's work goes on with the window hidden or the screen locked: the page is not put to sleep.
        for key in ["hiddenPageDOMTimerThrottlingEnabled", "pageVisibilityBasedProcessSuppressionEnabled"] {
            let setter = "_set" + key.prefix(1).uppercased() + key.dropFirst() + ":"
            if config.preferences.responds(to: NSSelectorFromString(setter)) { config.preferences.setValue(false, forKey: key) }
        }
        if argument("--snapshot") != nil {
            // Pictures for the docs are taken without anyone looking: frames are not drawn then, so drawing is driven by a timer.
            config.userContentController.addUserScript(WKUserScript(source: "window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16);", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "native")
        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        if #available(macOS 13.3, *) { webView.isInspectable = true }

        var size = NSSize(width: 1240, height: 820)
        if let s = argument("--size")?.split(separator: "x").compactMap({ Double($0) }), s.count == 2 { size = NSSize(width: s[0], height: s[1]) }
        // Pictures are light unless asked for; the app itself follows the system.
        if argument("--snapshot") != nil { NSApp.appearance = NSAppearance(named: argument("--appearance") == "dark" ? .darkAqua : .aqua) }
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.title = "Proyectos"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.minSize = NSSize(width: 860, height: 560)
        // The same grounds as --bg in app.css, so nothing flashes white before the page is drawn.
        window.backgroundColor = NSColor(name: nil) { look in
            look.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? NSColor(srgbRed: 33 / 255, green: 33 / 255, blue: 33 / 255, alpha: 1) : .white
        }
        if webView.responds(to: NSSelectorFromString("_setDrawsBackground:")) { webView.setValue(false, forKey: "drawsBackground") }
        window.isReleasedWhenClosed = false
        window.collectionBehavior.insert(.fullScreenPrimary)
        // The page fills the whole window, title bar included, so a web view alone would swallow
        // every drag. A thin native strip on top gives back what the hidden title bar did.
        let content = NSView(frame: NSRect(origin: .zero, size: size))
        webView.frame = content.bounds
        webView.autoresizingMask = [.width, .height]
        content.addSubview(webView)
        let strip = TitleStrip(frame: NSRect(x: 0, y: content.bounds.height - TitleStrip.height, width: content.bounds.width, height: TitleStrip.height))
        strip.autoresizingMask = [.width, .minYMargin]
        content.addSubview(strip)
        window.contentView = content
        // In full screen there is no window to move: the strip steps aside so clicks reach the page.
        NotificationCenter.default.addObserver(forName: NSWindow.willEnterFullScreenNotification, object: window, queue: .main) { _ in strip.isHidden = true }
        NotificationCenter.default.addObserver(forName: NSWindow.didExitFullScreenNotification, object: window, queue: .main) { _ in strip.isHidden = false }
        window.center()
        if argument("--snapshot") == nil { window.setFrameAutosaveName("Proyectos.main") }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        webView.loadFileURL(webDir.appendingPathComponent("index.html"), allowingReadAccessTo: webDir)
        if let out = argument("--snapshot") { scheduleSnapshot(to: out) }
        else {
            build = readBuild() ?? [:]
            Timer.scheduledTimer(withTimeInterval: 4, repeats: true) { [weak self] _ in self?.checkBuild() }
            if argument("--state") == nil {
                // Sparkle checks once a day on its own (Info.plist); this adds a quiet check at every launch.
                let controller = SPUStandardUpdaterController(startingUpdater: true, updaterDelegate: nil, userDriverDelegate: nil)
                updater = controller
                DispatchQueue.main.asyncAfter(deadline: .now() + 3) { if controller.updater.automaticallyChecksForUpdates { controller.updater.checkForUpdatesInBackground() } }
            }
        }
    }

    private func readBuild() -> [String: String]? {
        guard let dir = Bundle.main.resourcePath, let data = fm.contents(atPath: dir + "/build.json") else { return nil }
        return try? JSONSerialization.jsonObject(with: data) as? [String: String]
    }

    /// A new version was installed over this one. The app never closes itself: if only the
    /// interface changed it is loaded again in place; if the program changed, the interface
    /// offers to restart and the user decides when.
    private func checkBuild() {
        guard let now = readBuild(), !build.isEmpty, now != build else { buildSeen = ""; return }
        // Seen twice in a row: the copy of the new version has finished.
        let mark = (now["web"] ?? "") + (now["bin"] ?? "")
        guard buildSeen == mark else { buildSeen = mark; return }
        let program = now["bin"] != build["bin"]
        build = now
        buildSeen = ""
        NSLog("new build on disk: %@", program ? "program changed, offering a restart" : "interface changed, loading it again")
        send(["type": "update", "program": program])
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) { runs.values.forEach { $0.cancel() } }
    func applicationDidBecomeActive(_ notification: Notification) { send(["type": "app-active"]) }

    // MARK: Web → native

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else {
            replyHandler(nil, "bad message"); return
        }
        func background(_ work: @escaping () -> Any?) {
            DispatchQueue.global(qos: .userInitiated).async {
                let result = work()
                DispatchQueue.main.async { replyHandler(result, nil) }
            }
        }
        switch cmd {
        case "state.load":
            replyHandler((try? String(contentsOf: stateURL, encoding: .utf8)) ?? "", nil)

        case "state.save":
            guard let json = body["json"] as? String else { replyHandler(nil, "missing json"); return }
            // A settings file that cannot be read is never overwritten: it is set aside first.
            if let old = try? Data(contentsOf: stateURL), !old.isEmpty, (try? JSONSerialization.jsonObject(with: old)) == nil {
                let aside = stateURL.deletingPathExtension().lastPathComponent + ".ilegible-\(Int(Date().timeIntervalSince1970)).json"
                try? fm.copyItem(at: stateURL, to: stateURL.deletingLastPathComponent().appendingPathComponent(aside))
            }
            do { try json.write(to: stateURL, atomically: true, encoding: .utf8); replyHandler(true, nil) }
            catch { replyHandler(nil, error.localizedDescription) }

        case "data.load":
            // Every project's data in one go: its own file, or what Claude wrote for it.
            background {
                var all: [String: Any] = [:]
                for p in savedProjects() { all[p.id] = loadData(id: p.id, folder: p.folder) }
                return all
            }

        case "data.save":
            // What Claude wrote for a project. Kept in Application Support, never in the project.
            guard let id = body["id"] as? String, let json = body["json"] as? String, validId(id) else { replyHandler(nil, "bad id"); return }
            do { try json.write(to: dataDir.appendingPathComponent(id + ".json"), atomically: true, encoding: .utf8); replyHandler(true, nil) }
            catch { replyHandler(nil, error.localizedDescription) }

        case "folder.pick":
            let panel = NSOpenPanel()
            panel.canChooseDirectories = true
            panel.canChooseFiles = false
            panel.allowsMultipleSelection = false
            panel.canCreateDirectories = false
            panel.prompt = body["prompt"] as? String ?? "Elegir"
            panel.message = body["message"] as? String ?? "Elige la carpeta del proyecto"
            panel.beginSheetModal(for: window) { response in
                replyHandler(response == .OK ? (panel.url?.path ?? NSNull()) as Any : NSNull(), nil)
            }

        case "folder.inspect":
            // What a folder the user has just chosen looks like, to describe it before adding it.
            let folder = standard(body["folder"] as? String ?? "")
            background {
                var isDir: ObjCBool = false
                guard fm.fileExists(atPath: folder, isDirectory: &isDir), isDir.boolValue else { return ["missing": true] }
                var out: [String: Any] = ["missing": false, "path": folder, "name": URL(fileURLWithPath: folder).lastPathComponent]
                out["hasData"] = ownDataFile(in: folder) != nil
                out["hasPlan"] = planFileNames.contains { fm.fileExists(atPath: folder + "/" + $0) }
                out["isGit"] = fm.fileExists(atPath: folder + "/.git")
                return out
            }

        case "repo.clone":
            // A GitHub repository added by its address: a copy is kept in Application Support.
            // If the copy is already there it is brought up to date instead.
            guard let address = body["url"] as? String, let repo = githubRepo(address.trimmingCharacters(in: .whitespacesAndNewlines)) else {
                replyHandler(["ok": false, "error": "bad-url"], nil); return
            }
            background {
                let target = reposDir.appendingPathComponent(repo.owner + "__" + repo.name)
                let clean = "https://github.com/\(repo.owner)/\(repo.name).git"
                if fm.fileExists(atPath: target.appendingPathComponent(".git").path) {
                    guard let r = runGit(["pull", "--ff-only", "--quiet"], cwd: target) else { return ["ok": false, "error": "no-git"] }
                    return ["ok": true, "path": target.path, "name": repo.name, "url": clean, "fresh": r.code == 0]
                }
                guard let r = runGit(["clone", "--depth", "1", "--quiet", clean, target.path], cwd: reposDir) else { return ["ok": false, "error": "no-git"] }
                if r.code != 0 { return ["ok": false, "error": "clone-failed", "detail": String(r.out.suffix(300))] }
                return ["ok": true, "path": target.path, "name": repo.name, "url": clean, "fresh": true]
            }

        case "repo.pull":
            // Before reading a project that came from GitHub: bring its copy up to date.
            let folder = standard(body["folder"] as? String ?? "")
            guard isProjectFolder(folder), folder.hasPrefix(reposDir.standardizedFileURL.path + "/") else { replyHandler(false, nil); return }
            background { (runGit(["pull", "--ff-only", "--quiet"], cwd: URL(fileURLWithPath: folder))?.code ?? 1) == 0 }

        case "file.reveal":
            if let path = body["path"] as? String {
                NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: expand(path))])
            }
            replyHandler(true, nil)

        case "url.open":
            if let s = body["url"] as? String, let url = URL(string: s), ["https", "http", "claude"].contains(url.scheme ?? "") {
                NSWorkspace.shared.open(url)
            }
            replyHandler(true, nil)

        case "app.info":
            let info = Bundle.main.infoDictionary ?? [:]
            replyHandler(["version": info["CFBundleShortVersionString"] as? String ?? "", "statePath": stateURL.path, "dataPath": dataDir.path, "home": home,
                          "claudeApp": NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.anthropic.claudefordesktop") != nil,
                          "autoUpdate": updater?.updater.automaticallyChecksForUpdates ?? false, "canUpdate": updater != nil], nil)

        case "update.auto":
            // The switch in Ajustes: Sparkle keeps the choice (SUEnableAutomaticChecks in the user's defaults).
            if let on = body["on"] as? Bool { updater?.updater.automaticallyChecksForUpdates = on }
            replyHandler(updater?.updater.automaticallyChecksForUpdates ?? false, nil)

        case "update.check":
            // «Buscar actualizaciones» in Ajustes: Sparkle answers in its own window.
            checkForUpdates()
            replyHandler(updater != nil, nil)

        case "clipboard.write":
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(body["text"] as? String ?? "", forType: .string)
            replyHandler(true, nil)

        case "claude.status":
            background {
                guard let bin = locateClaude() else { return ["installed": false] }
                var result: [String: Any] = ["installed": true, "path": bin]
                if let status = runClaude(["auth", "status"]), let start = status.out.firstIndex(of: "{"),
                   let json = try? JSONSerialization.jsonObject(with: Data(status.out[start...].utf8)) as? [String: Any] {
                    // Only what the app needs to explain itself: never the email or the organisation.
                    result["loggedIn"] = json["loggedIn"] as? Bool ?? false
                    result["method"] = json["authMethod"] as? String ?? ""
                    result["plan"] = json["subscriptionType"] as? String ?? ""
                }
                return result
            }

        case "claude.login":
            // Signing in happens in Claude Code itself. Normally out of sight (the browser is all
            // the user sees); in the Terminal only when asked, as a way out if that fails.
            if body["terminal"] as? Bool != true {
                login?.cancel()
                let attempt = ClaudeLogin()
                login = attempt
                attempt.start { [weak self] reply in
                    if self?.login === attempt { self?.login = nil }
                    replyHandler(reply, nil)
                }
                return
            }
            let script = supportDir.appendingPathComponent("Conectar con Claude.command")
            let text = "#!/bin/zsh -il\nclear\necho 'Proyectos · inicio de sesión en Claude'\necho\nclaude auth login\necho\necho 'Listo. Ya puedes cerrar esta ventana y volver a Proyectos.'\n"
            do {
                try text.write(to: script, atomically: true, encoding: .utf8)
                try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: script.path)
                NSWorkspace.shared.open(script)
                replyHandler(true, nil)
            } catch { replyHandler(nil, error.localizedDescription) }

        case "claude.login.cancel":
            login?.cancel()
            replyHandler(true, nil)

        case "claude.run":
            guard let id = body["id"] as? String, let prompt = body["prompt"] as? String else { replyHandler(nil, "missing prompt"); return }
            // Claude may read a folder only when it is one of the user's projects.
            var folder: String? = nil
            if let asked = body["folder"] as? String {
                guard isProjectFolder(asked) else { replyHandler(["ok": false, "error": "failed", "detail": "Esa carpeta no es uno de tus proyectos."], nil); return }
                folder = standard(asked)
            }
            let run = ClaudeRun(id: id)
            runs[id] = run
            run.start(prompt: prompt, system: body["system"] as? String ?? "", model: body["model"] as? String ?? "claude-sonnet-5-6", folder: folder,
                      onText: { [weak self] text in self?.send(["type": "claude-text", "id": id, "text": text]) },
                      done: { [weak self] reply in self?.runs[id] = nil; replyHandler(reply, nil) })

        case "claude.cancel":
            if let id = body["id"] as? String { runs[id]?.cancel() }
            replyHandler(true, nil)

        case "claude.cancel.all":
            runs.values.forEach { $0.cancel() }
            replyHandler(true, nil)

        case "app.reload":
            NSLog("interface loaded again")
            webView.reload()
            replyHandler(true, nil)

        case "app.restart":
            // Asked for by the user, from the «new version» notice.
            let task = Process()
            task.executableURL = URL(fileURLWithPath: "/bin/sh")
            task.arguments = ["-c", "sleep 0.6; /usr/bin/open \"$0\"", Bundle.main.bundlePath]
            try? task.run()
            replyHandler(true, nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { NSApp.terminate(nil) }

        default:
            replyHandler(nil, "unknown command: \(cmd)")
        }
    }

    // MARK: Native → web

    private func send(_ message: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message), let json = String(data: data, encoding: .utf8) else { return }
        webView?.evaluateJavaScript("window.PRNative && window.PRNative.emit(\(json))", completionHandler: nil)
    }

    // Links never navigate the app away from its own page.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = action.request.url, url.isFileURL, url.path.hasPrefix(webDir.path) { decisionHandler(.allow); return }
        if action.navigationType == .linkActivated, let url = action.request.url, ["https", "http"].contains(url.scheme ?? "") {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(.cancel)
    }

    // MARK: Menu

    private func buildMenu() {
        let main = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) {
            let item = NSMenuItem(); let menu = NSMenu(title: title)
            items.forEach { menu.addItem($0) }
            item.submenu = menu; main.addItem(item)
        }
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = [.command]) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key); i.keyEquivalentModifierMask = mods; return i
        }
        add("Proyectos", [
            item("Acerca de Proyectos", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
            item("Versión \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")", nil),
            item("Buscar actualizaciones…", #selector(checkForUpdates)),
            .separator(),
            item("Ajustes…", #selector(openSettings), ","),
            .separator(),
            item("Ocultar Proyectos", #selector(NSApplication.hide(_:)), "h"),
            item("Ocultar otros", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            .separator(),
            item("Salir de Proyectos", #selector(NSApplication.terminate(_:)), "q"),
        ])
        add("Archivo", [
            item("Añadir proyecto…", #selector(addProject), "n"),
            item("Buscar", #selector(focusSearch), "f"),
            item("Volver a leer los datos", #selector(refresh), "r"),
            .separator(),
            item("Cerrar ventana", #selector(NSWindow.performClose(_:)), "w"),
        ])
        add("Edición", [
            item("Deshacer", Selector(("undo:")), "z"),
            item("Rehacer", Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item("Cortar", #selector(NSText.cut(_:)), "x"),
            item("Copiar", #selector(NSText.copy(_:)), "c"),
            item("Pegar", #selector(NSText.paste(_:)), "v"),
            item("Seleccionar todo", #selector(NSText.selectAll(_:)), "a"),
        ])
        add("Visualización", [
            item("Pantalla completa", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ])
        add("Ventana", [
            item("Minimizar", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Zoom", #selector(NSWindow.performZoom(_:))),
        ])
        NSApp.mainMenu = main
    }

    @objc private func checkForUpdates() { updater?.checkForUpdates(nil) }
    @objc private func openSettings() { send(["type": "menu", "action": "settings"]) }
    @objc private func focusSearch() { send(["type": "menu", "action": "search"]) }
    @objc private func refresh() { send(["type": "menu", "action": "refresh"]) }
    @objc private func addProject() { send(["type": "menu", "action": "add"]) }

    // MARK: Snapshot (development)

    private func scheduleSnapshot(to path: String) {
        let delay = Double(argument("--delay") ?? "") ?? 2.5
        let js = argument("--eval")
        // The page is ready once it has read the settings and the projects' data; only then is the script run.
        var tries = 0
        func whenReady(_ then: @escaping () -> Void) {
            webView.evaluateJavaScript("!!(window.PR && PR.data && PR.data.loaded)") { ready, _ in
                tries += 1
                if (ready as? Bool) == true || tries > 60 { then() } else { DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { whenReady(then) } }
            }
        }
        whenReady {
            if let js { self.webView.evaluateJavaScript(js + "\n;0") { _, error in if let error { print("eval error: \(error)") } } }
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                self.webView.evaluateJavaScript("JSON.stringify(window.__out === undefined ? null : window.__out)") { out, _ in
                    if let out = out as? String, out != "null" { print("out: \(out)") }
                    self.webView.takeSnapshot(with: nil) { image, error in
                        if let tiff = image?.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
                           let png = rep.representation(using: .png, properties: [:]) {
                            try? png.write(to: URL(fileURLWithPath: path))
                            print("snapshot: \(path)")
                        } else {
                            print("snapshot failed: \(String(describing: error))")
                        }
                        NSApp.terminate(nil)
                    }
                }
            }
        }
    }
}

// macOS 26 puts icons on some menu items by itself and indents the rest: menus are text only.
UserDefaults.standard.register(defaults: ["NSMenuEnableActionImages": false])
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
