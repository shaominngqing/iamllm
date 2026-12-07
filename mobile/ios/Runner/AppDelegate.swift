import Flutter
import UIKit
import UserNotifications

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private var pushChannel: FlutterMethodChannel?
  private var listening = false
  private var pendingRequest: String?

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    let channel = FlutterMethodChannel(
      name: "closeai/push", binaryMessenger: engineBridge.applicationRegistrar.messenger()
    )
    pushChannel = channel
    channel.setMethodCallHandler { [weak self] call, result in
      guard let self else { return }
      switch call.method {
      case "start":
        self.listening = true
        let request = self.pendingRequest
        self.pendingRequest = nil
        result(request)
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { allowed, error in
          DispatchQueue.main.async {
            guard self.listening, error == nil else { return }
            if allowed {
              UIApplication.shared.registerForRemoteNotifications()
            } else {
              channel.invokeMethod("token", arguments: "")
            }
          }
        }
      case "stop":
        self.listening = false
        self.pendingRequest = nil
        UIApplication.shared.unregisterForRemoteNotifications()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        result(nil)
      default:
        result(FlutterMethodNotImplemented)
      }
    }
  }

  override func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
    super.application(application, didRegisterForRemoteNotificationsWithDeviceToken: deviceToken)
    if listening {
      pushChannel?.invokeMethod("token", arguments: deviceToken.map { String(format: "%02x", $0) }.joined())
    }
  }

  func openNotification(_ response: UNNotificationResponse) {
    guard let id = response.notification.request.content.userInfo["request_id"] as? String else { return }
    if listening {
      pushChannel?.invokeMethod("open", arguments: id)
    } else {
      pendingRequest = id
    }
  }

  override func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                              withCompletionHandler completionHandler: @escaping () -> Void) {
    openNotification(response)
    completionHandler()
  }
}
