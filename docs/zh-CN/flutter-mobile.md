# Flutter 手机管理端

[English](../en/flutter-mobile.md) · [简体中文](flutter-mobile.md)

<p align="center">
  <img src="../images/mobile-inbox.png" width="23%" alt="真实 Flutter 会话列表">
  <img src="../images/mobile-conversation.png" width="23%" alt="真实 Flutter 回答页面">
  <img src="../images/mobile-automation.png" width="23%" alt="真实 Flutter 自动回复">
  <img src="../images/mobile-keys.png" width="23%" alt="真实 Flutter API 密钥">
</p>

`mobile/` 是可运行的 Flutter iOS/Android 工程，定位是“随时接管真人模型”，不是把桌面控制台所有低频设置塞进手机。

已实现：

- 扫码配对、8 位一次性配对码和管理员备用登录；
- Keychain/Keystore 安全存储与自动 refresh token 轮换；
- 待回答、已回答、已过期队列；
- ChatGPT 风格的四栏移动工作台与手机窄屏布局；
- SSE 断线重连和 `Last-Event-ID` 续传；
- 用户可见聊天、运行摘要、懒加载原始上下文；
- 多个流式 chunk 自动合并为一条助手消息；
- 带鉴权的图片预览和文件卡片；
- 快捷回复、草稿保存、逐段 chunk、空白结束规则；
- 工具选择和 JSON 参数调用；
- 自动回复规则与快捷话术的创建、编辑、启停和删除；
- API 密钥申请、额度设置、一次性密钥展示和撤销；
- 服务状态、公开资料和管理设备详情；
- 幂等 `chunk_id` 与跨设备回答冲突提示。

## 运行

```bash
cd mobile
flutter pub get
flutter run
```

## 首次配对

1. 在网页「服务与设备 → 连接新设备」生成二维码，在 App 点「扫描二维码连接」。二维码携带实例地址和 10 分钟内有效的 8 位一次性配对码。相机不可用时可手工输入这两项。
2. 如果 iOS 询问是否允许联网，请允许。首次配对若遇到域名解析失败，App 每 2 秒重试，最多重试 10 次。等待结束后点「用刚才的二维码重试」即可沿用原码。服务端提示配对码无效或过期时，在网页生成新码。
3. 登录后进入收件箱。回复完成或访客中止后会保留当前会话，正在编辑的草稿也会保留。统计数据在「设置 → 数据看板」中。

## iPhone 消息通知

在 Xcode 为 Runner 选择自己的开发团队和 Bundle ID，在对应 App ID 启用 Push Notifications，使用支持推送的描述文件签名。个人真机可以安装开发签名的 Release 构建。使用开发描述文件的设备对应 APNs 沙盒，TestFlight 和 App Store 分发通常对应生产环境。以签名后 App 的 `aps-environment` 为准。[Apple 签名权限说明](https://developer.apple.com/documentation/bundleresources/entitlements/aps-environment)

在服务端配置 APNs 后，登录 App 并允许通知。新待答请求的通知显示通用提醒，点开会进入对应会话。可以在 iPhone「设置 → 通知 → CloseAI」检查授权。服务端变量、容器挂载和验证步骤见[运维手册](operations.md#ios-apns)。

## 分发

公网实例使用 HTTPS。自用安装和商店分发都需要配置自己的应用标识和签名。Android 发布时配置自己的 keystore，商店分发另需准备隐私政策和商店素材。
