import AppKit
import Foundation

private struct CommandResult {
    let exitCode: Int32
    let output: String

    var succeeded: Bool { exitCode == 0 }
}

private final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let projectDirectory = "/Users/liugancheng/Documents/玄枢/ziwei-doushu"
    private let runtimePath = "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
    private let healthURL = URL(string: "http://localhost:3000/")!
    private let serviceQueue = DispatchQueue(label: "com.xuanshu.local.service")

    private var window: NSWindow!
    private var statusDot: NSView!
    private var statusLabel: NSTextField!
    private var detailLabel: NSTextField!
    private var progressIndicator: NSProgressIndicator!
    private var openButton: NSButton!
    private var shareButton: NSButton!
    private var healthTimer: Timer?
    private var healthCheckInFlight = false
    private var consecutiveHealthFailures = 0
    private var restartInFlight = false
    private var terminationRequested = false
    private var shutdownComplete = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        configureMenu()
        buildWindow()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        startManagedServer(openPageWhenReady: true)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag {
            window.makeKeyAndOrderFront(nil)
        }
        NSApp.activate(ignoringOtherApps: true)
        openWebsite()
        return true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if shutdownComplete {
            return .terminateNow
        }
        if terminationRequested {
            return .terminateLater
        }

        terminationRequested = true
        healthTimer?.invalidate()
        setStatus(
            title: "正在关闭服务",
            detail: "正在安全释放本地进程与 3000 端口…",
            color: NSColor(calibratedRed: 0.86, green: 0.66, blue: 0.33, alpha: 1),
            busy: true
        )
        openButton.isEnabled = false
        shareButton.isEnabled = false

        serviceQueue.async { [weak self, weak sender] in
            guard let self = self else { return }
            _ = self.runNpmScript("lan:stop")
            DispatchQueue.main.async {
                self.shutdownComplete = true
                sender?.reply(toApplicationShouldTerminate: true)
            }
        }
        return .terminateLater
    }

    func applicationWillTerminate(_ notification: Notification) {
        healthTimer?.invalidate()
    }

    private func configureMenu() {
        let mainMenu = NSMenu()
        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu()
        let openItem = NSMenuItem(
            title: "打开玄枢",
            action: #selector(openWebsiteAction),
            keyEquivalent: "o"
        )
        openItem.target = self
        appMenu.addItem(openItem)
        appMenu.addItem(.separator())
        appMenu.addItem(
            withTitle: "退出玄枢本地版",
            action: #selector(NSApplication.terminate(_:)),
            keyEquivalent: "q"
        )
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)
        NSApp.mainMenu = mainMenu
    }

    private func buildWindow() {
        let frame = NSRect(x: 0, y: 0, width: 520, height: 330)
        window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        window.title = "玄枢本地版"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isMovableByWindowBackground = true
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()

        let visualEffect = NSVisualEffectView(frame: frame)
        visualEffect.material = .underWindowBackground
        visualEffect.blendingMode = .behindWindow
        visualEffect.state = .active
        window.contentView = visualEffect

        let content = NSView()
        content.translatesAutoresizingMaskIntoConstraints = false
        visualEffect.addSubview(content)

        let iconView = NSImageView()
        iconView.image = NSApp.applicationIconImage
        iconView.imageScaling = .scaleProportionallyUpOrDown
        iconView.translatesAutoresizingMaskIntoConstraints = false

        let titleLabel = label(
            "玄枢本地版",
            font: .systemFont(ofSize: 28, weight: .semibold),
            color: NSColor(calibratedRed: 0.77, green: 0.91, blue: 0.92, alpha: 1)
        )
        let subtitleLabel = label(
            "应用打开，服务在线；应用退出，服务关闭。",
            font: .systemFont(ofSize: 14, weight: .regular),
            color: .secondaryLabelColor
        )

        statusDot = NSView()
        statusDot.wantsLayer = true
        statusDot.layer?.cornerRadius = 5
        statusDot.translatesAutoresizingMaskIntoConstraints = false

        statusLabel = label(
            "准备启动",
            font: .systemFont(ofSize: 16, weight: .medium),
            color: .labelColor
        )
        detailLabel = label(
            "正在检查本地运行环境…",
            font: .systemFont(ofSize: 13, weight: .regular),
            color: .secondaryLabelColor
        )
        detailLabel.maximumNumberOfLines = 2
        detailLabel.lineBreakMode = .byWordWrapping

        progressIndicator = NSProgressIndicator()
        progressIndicator.style = .spinning
        progressIndicator.controlSize = .small
        progressIndicator.translatesAutoresizingMaskIntoConstraints = false

        let statusRow = NSStackView(views: [statusDot, statusLabel, progressIndicator])
        statusRow.orientation = .horizontal
        statusRow.alignment = .centerY
        statusRow.spacing = 10
        statusRow.translatesAutoresizingMaskIntoConstraints = false

        openButton = NSButton(title: "打开玄枢", target: self, action: #selector(openWebsiteAction))
        openButton.bezelStyle = .rounded
        openButton.controlSize = .regular
        openButton.keyEquivalent = "\r"
        openButton.isEnabled = false

        shareButton = NSButton(title: "复制手机地址", target: self, action: #selector(copyShareURL))
        shareButton.bezelStyle = .rounded
        shareButton.controlSize = .regular
        shareButton.isEnabled = false

        let quitButton = NSButton(title: "停止并退出", target: NSApp, action: #selector(NSApplication.terminate(_:)))
        quitButton.bezelStyle = .rounded
        quitButton.controlSize = .regular

        let buttonRow = NSStackView(views: [openButton, shareButton, quitButton])
        buttonRow.orientation = .horizontal
        buttonRow.alignment = .centerY
        buttonRow.distribution = .fillEqually
        buttonRow.spacing = 10
        buttonRow.translatesAutoresizingMaskIntoConstraints = false

        let divider = NSBox()
        divider.boxType = .separator
        divider.translatesAutoresizingMaskIntoConstraints = false

        content.addSubview(iconView)
        content.addSubview(titleLabel)
        content.addSubview(subtitleLabel)
        content.addSubview(statusRow)
        content.addSubview(detailLabel)
        content.addSubview(divider)
        content.addSubview(buttonRow)

        NSLayoutConstraint.activate([
            content.leadingAnchor.constraint(equalTo: visualEffect.leadingAnchor, constant: 30),
            content.trailingAnchor.constraint(equalTo: visualEffect.trailingAnchor, constant: -30),
            content.topAnchor.constraint(equalTo: visualEffect.topAnchor, constant: 34),
            content.bottomAnchor.constraint(equalTo: visualEffect.bottomAnchor, constant: -28),

            iconView.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            iconView.topAnchor.constraint(equalTo: content.topAnchor),
            iconView.widthAnchor.constraint(equalToConstant: 64),
            iconView.heightAnchor.constraint(equalToConstant: 64),

            titleLabel.leadingAnchor.constraint(equalTo: iconView.trailingAnchor, constant: 16),
            titleLabel.topAnchor.constraint(equalTo: iconView.topAnchor, constant: 4),
            titleLabel.trailingAnchor.constraint(lessThanOrEqualTo: content.trailingAnchor),

            subtitleLabel.leadingAnchor.constraint(equalTo: titleLabel.leadingAnchor),
            subtitleLabel.topAnchor.constraint(equalTo: titleLabel.bottomAnchor, constant: 7),
            subtitleLabel.trailingAnchor.constraint(lessThanOrEqualTo: content.trailingAnchor),

            statusRow.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            statusRow.topAnchor.constraint(equalTo: iconView.bottomAnchor, constant: 34),
            statusRow.trailingAnchor.constraint(lessThanOrEqualTo: content.trailingAnchor),

            statusDot.widthAnchor.constraint(equalToConstant: 10),
            statusDot.heightAnchor.constraint(equalToConstant: 10),
            progressIndicator.widthAnchor.constraint(equalToConstant: 16),
            progressIndicator.heightAnchor.constraint(equalToConstant: 16),

            detailLabel.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            detailLabel.topAnchor.constraint(equalTo: statusRow.bottomAnchor, constant: 10),
            detailLabel.trailingAnchor.constraint(equalTo: content.trailingAnchor),

            divider.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            divider.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            divider.topAnchor.constraint(equalTo: detailLabel.bottomAnchor, constant: 25),

            buttonRow.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            buttonRow.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            buttonRow.topAnchor.constraint(equalTo: divider.bottomAnchor, constant: 22),
            buttonRow.heightAnchor.constraint(equalToConstant: 38),
            buttonRow.bottomAnchor.constraint(lessThanOrEqualTo: content.bottomAnchor),
        ])

        setStatus(
            title: "准备启动",
            detail: "正在检查本地运行环境…",
            color: NSColor(calibratedRed: 0.86, green: 0.66, blue: 0.33, alpha: 1),
            busy: true
        )
    }

    private func label(_ text: String, font: NSFont, color: NSColor) -> NSTextField {
        let field = NSTextField(labelWithString: text)
        field.font = font
        field.textColor = color
        field.translatesAutoresizingMaskIntoConstraints = false
        return field
    }

    private func setStatus(title: String, detail: String, color: NSColor, busy: Bool) {
        statusLabel.stringValue = title
        detailLabel.stringValue = detail
        statusDot.layer?.backgroundColor = color.cgColor
        if busy {
            progressIndicator.startAnimation(nil)
            progressIndicator.isHidden = false
        } else {
            progressIndicator.stopAnimation(nil)
            progressIndicator.isHidden = true
        }
    }

    private func startManagedServer(openPageWhenReady: Bool, recovery: Bool = false) {
        guard !terminationRequested else { return }
        restartInFlight = true
        openButton.isEnabled = false
        shareButton.isEnabled = false
        setStatus(
            title: recovery ? "正在恢复服务" : "正在启动服务",
            detail: recovery ? "健康检查连续失败，正在自动重启…" : "首次启动通常需要数秒，请稍候。",
            color: NSColor(calibratedRed: 0.86, green: 0.66, blue: 0.33, alpha: 1),
            busy: true
        )

        serviceQueue.async { [weak self] in
            guard let self = self else { return }
            let result = self.runNpmScript("lan:restart")
            let urlResult = result.succeeded ? self.runNpmScript("lan:url") : nil

            DispatchQueue.main.async {
                self.restartInFlight = false
                guard !self.terminationRequested else { return }
                if result.succeeded, let urlText = urlResult?.output, let url = self.lastURL(in: urlText) {
                    self.consecutiveHealthFailures = 0
                    self.openButton.isEnabled = true
                    self.shareButton.isEnabled = true
                    self.setStatus(
                        title: "服务已在线",
                        detail: "本机与同一 Wi-Fi 下的设备均可访问。关闭此 App 会同步关闭服务。",
                        color: NSColor(calibratedRed: 0.35, green: 0.76, blue: 0.66, alpha: 1),
                        busy: false
                    )
                    self.startHealthMonitoring()
                    if openPageWhenReady {
                        NSWorkspace.shared.open(url)
                    }
                    return
                }

                let message = self.conciseError(result.output)
                self.setStatus(
                    title: "服务启动失败",
                    detail: message,
                    color: NSColor(calibratedRed: 0.88, green: 0.38, blue: 0.45, alpha: 1),
                    busy: false
                )
                self.openButton.isEnabled = true
            }
        }
    }

    private func startHealthMonitoring() {
        healthTimer?.invalidate()
        healthTimer = Timer.scheduledTimer(withTimeInterval: 8, repeats: true) { [weak self] _ in
            self?.checkHealth()
        }
        healthTimer?.tolerance = 1
        RunLoop.main.add(healthTimer!, forMode: .common)
    }

    private func checkHealth() {
        guard !terminationRequested, !restartInFlight, !healthCheckInFlight else { return }
        healthCheckInFlight = true

        var request = URLRequest(url: healthURL)
        request.httpMethod = "HEAD"
        request.timeoutInterval = 5
        URLSession.shared.dataTask(with: request) { [weak self] _, response, error in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.healthCheckInFlight = false
                guard !self.terminationRequested else { return }

                let statusCode = (response as? HTTPURLResponse)?.statusCode ?? 0
                if error == nil, (200..<500).contains(statusCode) {
                    self.consecutiveHealthFailures = 0
                    return
                }

                self.consecutiveHealthFailures += 1
                if self.consecutiveHealthFailures >= 2 {
                    self.startManagedServer(openPageWhenReady: false, recovery: true)
                } else {
                    self.setStatus(
                        title: "正在确认服务状态",
                        detail: "本地页面暂未响应，将再次检查。",
                        color: NSColor(calibratedRed: 0.86, green: 0.66, blue: 0.33, alpha: 1),
                        busy: true
                    )
                }
            }
        }.resume()
    }

    @objc private func openWebsiteAction() {
        openWebsite()
    }

    private func openWebsite() {
        guard !terminationRequested else { return }
        if restartInFlight {
            window.makeKeyAndOrderFront(nil)
            return
        }

        serviceQueue.async { [weak self] in
            guard let self = self else { return }
            let result = self.runNpmScript("lan:url")
            DispatchQueue.main.async {
                guard let url = self.lastURL(in: result.output) else {
                    self.startManagedServer(openPageWhenReady: true)
                    return
                }
                NSWorkspace.shared.open(url)
            }
        }
    }

    @objc private func copyShareURL() {
        guard !terminationRequested else { return }
        shareButton.isEnabled = false
        serviceQueue.async { [weak self] in
            guard let self = self else { return }
            let result = self.runNpmScript("lan:share")
            DispatchQueue.main.async {
                self.shareButton.isEnabled = true
                guard result.succeeded, let url = self.lastURL(in: result.output) else {
                    self.setStatus(
                        title: "地址生成失败",
                        detail: self.conciseError(result.output),
                        color: NSColor(calibratedRed: 0.88, green: 0.38, blue: 0.45, alpha: 1),
                        busy: false
                    )
                    return
                }
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(url.absoluteString, forType: .string)
                self.setStatus(
                    title: "手机地址已复制",
                    detail: "请在同一 Wi-Fi 下的手机浏览器中打开该地址。",
                    color: NSColor(calibratedRed: 0.35, green: 0.76, blue: 0.66, alpha: 1),
                    busy: false
                )
            }
        }
    }

    private func runNpmScript(_ script: String) -> CommandResult {
        let npmCandidates = ["/usr/local/bin/npm", "/opt/homebrew/bin/npm"]
        guard let npmPath = npmCandidates.first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else {
            return CommandResult(exitCode: 127, output: "没有找到 npm，请先安装 Node.js。")
        }

        let process = Process()
        let pipe = Pipe()
        process.executableURL = URL(fileURLWithPath: npmPath)
        process.arguments = ["run", "--silent", script]
        process.currentDirectoryURL = URL(fileURLWithPath: projectDirectory, isDirectory: true)
        process.standardOutput = pipe
        process.standardError = pipe
        var environment = ProcessInfo.processInfo.environment
        environment["PATH"] = runtimePath
        process.environment = environment

        do {
            try process.run()
            process.waitUntilExit()
            let data = pipe.fileHandleForReading.readDataToEndOfFile()
            let output = String(data: data, encoding: .utf8) ?? ""
            return CommandResult(exitCode: process.terminationStatus, output: output)
        } catch {
            return CommandResult(exitCode: 126, output: error.localizedDescription)
        }
    }

    private func lastURL(in output: String) -> URL? {
        output
            .split(whereSeparator: \.isNewline)
            .reversed()
            .compactMap { URL(string: String($0).trimmingCharacters(in: .whitespacesAndNewlines)) }
            .first { $0.scheme == "http" || $0.scheme == "https" }
    }

    private func conciseError(_ output: String) -> String {
        let lines = output
            .split(whereSeparator: \.isNewline)
            .map(String.init)
            .filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        return lines.suffix(2).joined(separator: " ").prefix(180).description
            .replacingOccurrences(of: "Port 3000 is already in use by another process.", with: "3000 端口正被其他程序占用。")
    }
}

let application = NSApplication.shared
private let delegate = AppDelegate()
application.delegate = delegate
application.run()
