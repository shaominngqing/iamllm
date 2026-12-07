import 'dart:convert';
import 'dart:io';

import 'package:closeai_mobile/api_client.dart';
import 'package:closeai_mobile/pairing_payload.dart';
import 'package:closeai_mobile/screens/login_screen.dart';
import 'package:closeai_mobile/session_store.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

const qr = PairingPayload(server: 'https://test.example', code: '12345678');

Future<void> scan(
  WidgetTester tester,
  MockClientHandler handle, {
  VoidCallback? onDone,
}) async {
  FlutterSecureStorage.setMockInitialValues({});
  final api = http.runWithClient(
    () => APIClient(SessionStore()),
    () => MockClient(handle),
  );
  addTearDown(api.close);
  await tester.pumpWidget(
    MaterialApp(
      home: LoginScreen(api: api, onDone: onDone ?? () {}),
    ),
  );
  await tester.tap(find.text('扫描二维码连接'));
  // Return the scanner result without starting a physical camera in the test.
  tester.state<NavigatorState>(find.byType(Navigator)).pop(qr);
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 400));
}

void main() {
  testWidgets('one scan connects when DNS becomes available', (tester) async {
    var attempts = 0;
    var connected = 0;
    await scan(tester, (request) async {
      expect(request.url.toString(), '${qr.server}/admin/api/v1/auth/pair');
      expect(jsonDecode(request.body)['code'], qr.code);
      if (++attempts == 1) throw const SocketException('Failed host lookup');
      return http.Response(
        '{"access_token":"a","refresh_token":"r","device":{"id":"phone"}}',
        200,
      );
    }, onDone: () => connected++);
    expect(find.textContaining('正在等待网络'), findsOneWidget);
    await tester.pump(const Duration(seconds: 2));
    expect(connected, 1);
    expect(attempts, 2);
  });

  testWidgets('a prolonged DNS failure keeps the QR for manual retry', (
    tester,
  ) async {
    var online = false;
    var attempts = 0;
    await scan(tester, (request) async {
      attempts++;
      expect(jsonDecode(request.body)['code'], qr.code);
      if (!online) throw const SocketException('Failed host lookup');
      return http.Response.bytes(
        utf8.encode('{"error":{"message":"配对码无效或已过期"}}'),
        401,
      );
    });
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(seconds: 2));
    }
    final retry = find.text('用刚才的二维码重试');
    expect(retry, findsOneWidget);
    final beforeRetry = attempts;
    online = true;
    await tester.ensureVisible(retry);
    await tester.tap(retry);
    await tester.pumpAndSettle();
    expect(attempts, beforeRetry + 1);
    expect(find.text('配对码无效或已过期'), findsOneWidget);
    expect(retry, findsNothing);
  });

  testWidgets('a lost response does not automatically replay the code', (
    tester,
  ) async {
    var attempts = 0;
    await scan(tester, (_) async {
      attempts++;
      throw const SocketException('Connection reset by peer');
    });
    await tester.pump(const Duration(seconds: 30));
    expect(attempts, 1);
    expect(find.text('用刚才的二维码重试'), findsOneWidget);
    expect(find.textContaining('SocketException'), findsNothing);
  });
}
