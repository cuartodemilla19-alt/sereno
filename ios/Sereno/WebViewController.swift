import UIKit
import WebKit
import UserNotifications

/// Sirve los archivos de la carpeta `web` del paquete bajo el esquema sereno://app/
/// para que la página tenga un origen propio y su almacenamiento local persista.
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    private let root: URL

    init(root: URL) {
        self.root = root
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else { return }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let fileURL = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        guard fileURL.path.hasPrefix(root.standardizedFileURL.path),
              let data = try? Data(contentsOf: fileURL) else {
            urlSchemeTask.didFailWithError(NSError(domain: NSURLErrorDomain, code: NSURLErrorFileDoesNotExist))
            return
        }
        let headers = [
            "Content-Type": BundleSchemeHandler.mimeType(for: fileURL.pathExtension),
            "Content-Length": String(data.count),
            "Cache-Control": "no-cache",
        ]
        if let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers) {
            urlSchemeTask.didReceive(response)
        }
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private static func mimeType(for ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        default: return "application/octet-stream"
        }
    }
}

/// Evita el ciclo de retención entre WKUserContentController y el controlador.
final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}

final class WebViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate {
    private var webView: WKWebView!

    private var dataURL: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("sereno-datos.json")
    }

    override func loadView() {
        let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundleSchemeHandler(root: webRoot), forURLScheme: "sereno")
        config.websiteDataStore = .default()

        let controller = WKUserContentController()
        controller.add(WeakMessageHandler(self), name: "sereno")
        // Copia de seguridad nativa: si el almacenamiento web se perdiera, la app la recupera.
        if let data = try? Data(contentsOf: dataURL),
           (try? JSONSerialization.jsonObject(with: data)) != nil,
           let json = String(data: data, encoding: .utf8) {
            let script = WKUserScript(source: "window.__SERENO_NATIVE__ = \(json);",
                                      injectionTime: .atDocumentStart, forMainFrameOnly: true)
            controller.addUserScript(script)
        }
        config.userContentController = controller

        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.scrollView.backgroundColor = .systemBackground
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        view = webView
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        if let url = URL(string: "sereno://app/index.html") {
            webView.load(URLRequest(url: url))
        }
    }

    // Abre los enlaces externos en Safari.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url, let scheme = url.scheme, scheme == "http" || scheme == "https" {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    // MARK: - Mensajes desde JavaScript

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "save":
            if let json = body["json"] as? String {
                try? json.write(to: dataURL, atomically: true, encoding: .utf8)
            }
        case "reminders":
            scheduleReminders(body["items"] as? [[String: Any]] ?? [])
        case "badge":
            setBadge((body["count"] as? NSNumber)?.intValue ?? 0)
        case "haptic":
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        case "requestNotifications":
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
        case "export":
            if let json = body["json"] as? String {
                share(json: json, name: body["name"] as? String ?? "sereno-copia.json")
            }
        default:
            break
        }
    }

    private func scheduleReminders(_ items: [[String: Any]]) {
        Reminders.schedule(items)
    }

    private func setBadge(_ count: Int) {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            guard settings.authorizationStatus == .authorized else { return }
            if #available(iOS 16.0, *) {
                center.setBadgeCount(count)
            } else {
                DispatchQueue.main.async { UIApplication.shared.applicationIconBadgeNumber = count }
            }
        }
    }

    private func share(json: String, name: String) {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        do {
            try json.write(to: url, atomically: true, encoding: .utf8)
        } catch {
            return
        }
        let activity = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        if let popover = activity.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            popover.permittedArrowDirections = []
        }
        present(activity, animated: true)
    }
}

/// Programa los recordatorios como notificaciones locales de iOS.
enum Reminders {
    static func schedule(_ items: [[String: Any]]) {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            if settings.authorizationStatus == .notDetermined && !items.isEmpty {
                center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                    if granted { add(items, to: center) }
                }
                return
            }
            add(items, to: center)
        }
    }

    private static func add(_ items: [[String: Any]], to center: UNUserNotificationCenter) {
        center.removeAllPendingNotificationRequests()
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd'T'HH:mm"
        let now = Date()
        var scheduled = 0
        for item in items {
            guard scheduled < 60,
                  let id = item["id"] as? String,
                  let dateString = item["date"] as? String,
                  let date = formatter.date(from: dateString),
                  date > now else { continue }
            let content = UNMutableNotificationContent()
            content.title = (item["title"] as? String) ?? "Tarea"
            content.body = (item["body"] as? String) ?? "Recordatorio de Sereno"
            content.sound = .default
            let components = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: date)
            let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
            center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
            scheduled += 1
        }
    }
}
