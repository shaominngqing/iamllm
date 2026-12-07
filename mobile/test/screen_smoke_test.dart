import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:closeai_mobile/api_client.dart';
import 'package:closeai_mobile/design.dart';
import 'package:closeai_mobile/models.dart';
import 'package:closeai_mobile/screens/home_shell.dart';
import 'package:closeai_mobile/screens/conversation_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:closeai_mobile/screens/login_screen.dart';
import 'package:closeai_mobile/session_store.dart';

void main() {
  testWidgets('login never inherits text decoration', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: closeaiTheme(),
        builder: (context, child) => DefaultTextStyle.merge(
          style: const TextStyle(
            decoration: TextDecoration.none,
            decorationColor: Colors.transparent,
            decorationThickness: 0,
          ),
          child: child ?? const SizedBox.shrink(),
        ),
        home: LoginScreen(api: _FakeAPI(), onDone: () {}),
      ),
    );

    final style = DefaultTextStyle.of(
      tester.element(find.text('连接你的 LLM')),
    ).style;
    expect(style.decoration, TextDecoration.none);
    expect(style.decorationColor, Colors.transparent);
  });

  testWidgets('mobile console works at a phone viewport', (tester) async {
    tester.view.physicalSize = const Size(430, 932);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        theme: closeaiTheme(),
        home: HomeShell(api: _FakeAPI(), onLogout: () async {}),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('会话'), findsWidgets);
    expect(find.text('在吗'), findsWidgets);
    final inheritedText = DefaultTextStyle.of(
      tester.element(find.text('在吗').first),
    ).style;
    expect(inheritedText.decoration, anyOf(isNull, TextDecoration.none));
    expect(inheritedText.color, isNot(const Color(0xd0ff0000)));

    await tester.tap(find.text('自动回复').last);
    await tester.pumpAndSettle();
    expect(find.textContaining('自动规则'), findsWidgets);
    expect(find.text('在吗就先应一声'), findsOneWidget);

    await tester.tap(find.text('密钥').last);
    await tester.pumpAndSettle();
    expect(find.text('体验用户'), findsOneWidget);
    expect(find.text('sk-ab••••••••cdef'), findsOneWidget);

    await tester.tap(find.text('设置').last);
    await tester.pumpAndSettle();
    expect(find.text('iam-alice'), findsWidgets);
    expect(find.text('这台测试手机'), findsOneWidget);

    await tester.tap(find.text('数据看板'));
    await tester.pumpAndSettle();
    expect(find.text('活跃访客'), findsOneWidget);
    expect(find.text('12-04   7 条请求'), findsOneWidget);
    await tester.tap(find.text('今天'));
    await tester.pumpAndSettle();
    expect(find.text('12:00   1 条请求'), findsOneWidget);
    await tester.tap(find.text('访客'));
    await tester.pumpAndSettle();
    expect(find.text('12:00   1 位已识别访客'), findsOneWidget);
  });

  testWidgets('stream chunks render as one assistant message', (tester) async {
    tester.view.physicalSize = const Size(430, 932);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final api = _FakeAPI();

    await tester.pumpWidget(
      MaterialApp(
        theme: closeaiTheme(),
        home: HomeShell(api: api, onLogout: () async {}),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('在吗').first);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.text('在，灵魂在线。'), findsOneWidget);
    expect(find.text('灵魂在线'), findsNothing);
  });

  testWidgets('guest stop freezes the reply and closes the composer', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    final api = _FakeAPI();
    await tester.pumpWidget(
      MaterialApp(
        home: ConversationScreen(api: api, id: api.sample.id),
      ),
    );
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), '未发送');
    api.current = HumanRequest.fromJson({
      'id': api.sample.id,
      'status': 'answered',
      'answer_source': 'guest_stop',
      'answer': '在，',
    });
    await tester.pump(const Duration(seconds: 2));
    await tester.pumpAndSettle();
    expect(find.text('在，'), findsOneWidget);
    expect(find.text('访客已停止回复'), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
  });

  testWidgets('retrying a chunk keeps its id and whitespace', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final api = _FakeAPI();
    await tester.pumpWidget(
      MaterialApp(
        theme: closeaiTheme(),
        home: ConversationScreen(api: api, id: api.sample.id),
      ),
    );
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), ' hello ');
    await tester.tap(find.byTooltip('发送一段'));
    await tester.pump();
    await tester.tap(find.text('重试'));
    await tester.pump();
    expect(api.chunks.length, 2);
    expect(api.chunks.first.$2, ' hello ');
    expect(api.chunks.last, api.chunks.first);
    await tester.pumpWidget(const SizedBox());
  });

  for (final stopped in [false, true]) {
    testWidgets(
      'follow new messages after ${stopped ? "a stop" : "an answer"}',
      (tester) async {
        SharedPreferences.setMockInitialValues({});
        final api = _FakeAPI();
        final incoming = StreamController<AdminEvent>();
        addTearDown(incoming.close);
        api.eventStream = incoming.stream;
        final old = HumanRequest.fromJson({
          'id': 'old',
          'preview': '已有待办',
          'status': 'pending',
        });
        final next = HumanRequest.fromJson({
          'id': 'next',
          'preview': '新的提问',
          'status': 'pending',
        });
        api.pending = [api.sample, old];
        await tester.pumpWidget(
          MaterialApp(
            theme: closeaiTheme(),
            home: HomeShell(api: api, onLogout: () async {}),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('在吗').first);
        await tester.pumpAndSettle();

        if (stopped) {
          api.current = HumanRequest.fromJson({
            'id': api.sample.id,
            'preview': '在吗',
            'status': 'answered',
            'answer': '在，',
            'answer_source': 'guest_stop',
          });
          api.pending = [old];
          await tester.pump(const Duration(seconds: 2));
        } else {
          await tester.tap(find.text('完成'));
        }
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 2));
        await tester.pumpAndSettle();
        expect(find.text('在吗'), findsWidgets);
        expect(find.text(stopped ? '访客已停止回复' : '在，灵魂在线。'), findsOneWidget);
        expect(find.text('已有待办'), findsNothing);
        expect(find.byType(TextField), findsNothing);

        api.pending = [next, old];
        incoming.add(AdminEvent(1, 'request.created', next.id, {}));
        await tester.pumpAndSettle();
        expect(find.text('新的提问'), findsOneWidget);
        expect(find.byType(TextField), findsOneWidget);
        await tester.enterText(find.byType(TextField), '正在回复');
        api.pending!.insert(
          0,
          HumanRequest.fromJson({
            'id': 'later',
            'preview': '稍后的提问',
            'status': 'pending',
          }),
        );
        incoming.add(AdminEvent(2, 'request.created', 'later', {}));
        await tester.pumpAndSettle();
        expect(find.text('正在回复'), findsOneWidget);
        expect(find.text('稍后的提问'), findsNothing);
        await tester.pumpWidget(const SizedBox());
      },
    );
  }
}

class _FakeAPI extends APIClient {
  _FakeAPI() : super(SessionStore());

  HumanRequest? current;
  List<HumanRequest>? pending;
  Stream<AdminEvent> eventStream = const Stream.empty();

  HumanRequest get sample => HumanRequest(
    id: 'req_mobile',
    preview: '在吗',
    status: 'pending',
    source: 'openai_chat',
    model: 'iam-alice',
    createdAt: DateTime.now().millisecondsSinceEpoch,
    contextChars: 12,
    toolCount: 0,
    attachmentCount: 0,
    streamChunkCount: 3,
    messages: [ChatMessage('user', '在吗')],
    chunks: [StreamChunk(3, '。'), StreamChunk(1, '在，'), StreamChunk(2, '灵魂在线')],
    clientOnline: true,
  );

  @override
  Stream<AdminEvent> events() => eventStream;

  @override
  Future<List<HumanRequest>> requests({String status = 'pending'}) async =>
      status == 'pending' ? pending ?? [sample] : [];

  @override
  Future<HumanRequest> request(String id) async =>
      pending?.where((item) => item.id == id).firstOrNull ?? current ?? sample;

  @override
  Future<HumanRequest> markRead(String id) async => sample;

  @override
  Future<HumanRequest> saveDraft(String id, String content) async => sample;

  @override
  Future<List<ChatMessage>> rawMessages(String id) async => sample.messages;

  @override
  Future<List<QuickReply>> quickReplies({bool all = false}) async => [
    QuickReply(id: 'quick_1', title: '收到', content: '收到，我先看一下。'),
  ];

  final chunks = <(String, String)>[];

  @override
  Future<void> sendChunk(String id, String chunkId, String content) async {
    chunks.add((chunkId, content));
    if (chunks.length == 1) throw Exception('response lost');
  }

  @override
  Future<void> complete(String id) async {
    pending?.removeWhere((item) => item.id == id);
    current = HumanRequest.fromJson({
      'id': id,
      'preview': '在吗',
      'status': 'answered',
      'answer': sample.streamedAnswer,
    });
  }

  @override
  Future<void> answer(String id, String content) async {}

  @override
  Future<List<AutoReplyRule>> autoRules() async => [
    AutoReplyRule(
      id: 'rule_1',
      name: '在吗就先应一声',
      pattern: '在吗',
      responseText: '在的，脑子正在开机。',
    ),
  ];

  @override
  Future<List<APIKeyItem>> apiKeys() async => [
    APIKeyItem(
      id: 'key_1',
      name: '体验用户',
      keyHint: 'sk-ab••••••••cdef',
      active: true,
      isMaster: false,
      rateLimit: 10,
      dailyLimit: 100,
      concurrentLimit: 3,
      usageMinute: 1,
      usageToday: 8,
      pending: 0,
    ),
  ];

  @override
  Future<ServiceOverview> overview() async => ServiceOverview(
    model: 'iam-alice',
    runtime: 'go',
    database: 'sqlite',
    environment: 'local',
    publicBaseUrl: 'http://192.0.2.10:8000',
    pending: 1,
    devices: 1,
    managedKeys: 1,
    timeoutSeconds: 300,
    chunkDelayMs: 10,
    chunkChars: 3,
  );

  @override
  Future<AnalyticsReport> analytics(int days) async {
    const start = '2026-12-04T12:00:00+08:00';
    return AnalyticsReport.fromJson({
      'start': start,
      'as_of': start,
      'timezone': 'Asia/Shanghai',
      'days': days,
      'requests': days,
      'visitors': 1,
      'outcomes': {'answered': days, 'stopped': 0, 'pending': 0, 'expired': 0},
      'sources': {'guest_chat': days},
      'trend': [
        {'start': start, 'requests': days, 'visitors': 1},
      ],
    });
  }

  @override
  Future<ModelProfile> profile() async => ModelProfile(
    displayName: 'iam-alice',
    bio: '一个真人驱动的多模态模型。',
    skills: const ['看图', '写代码', '偶尔走神'],
  );

  @override
  Future<({String currentDeviceId, List<Device> items})> devices() async => (
    currentDeviceId: 'device_1',
    items: [
      Device(
        id: 'device_1',
        name: '这台测试手机',
        platform: 'android',
        model: '23127PN0CC',
        appVersion: '0.1.0+1',
        lastSeenAt: DateTime.now().millisecondsSinceEpoch,
      ),
    ],
  );
}
