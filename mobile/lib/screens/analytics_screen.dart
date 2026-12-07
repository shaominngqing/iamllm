import 'dart:math' as math;

import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import '../api_client.dart';
import '../design.dart';
import '../models.dart';

class AnalyticsScreen extends StatefulWidget {
  const AnalyticsScreen({super.key, required this.api});
  final APIClient api;
  @override
  State<AnalyticsScreen> createState() => _AnalyticsScreenState();
}

class _AnalyticsScreenState extends State<AnalyticsScreen> {
  int days = 7;
  bool visitors = false;
  int? selected;
  late Future<AnalyticsReport> report = widget.api.analytics(days);

  void load(int period) {
    setState(() {
      days = period;
      selected = null;
      report = widget.api.analytics(days);
    });
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('数据看板'),
      actions: [
        IconButton(
          tooltip: '刷新统计',
          icon: const Icon(CupertinoIcons.refresh),
          onPressed: () => load(days),
        ),
      ],
    ),
    body: ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        CupertinoSlidingSegmentedControl<int>(
          groupValue: days,
          children: const {1: Text('今天'), 7: Text('近 7 天'), 30: Text('近 30 天')},
          onValueChanged: (value) {
            if (value != null && value != days) load(value);
          },
        ),
        const SizedBox(height: 14),
        FutureBuilder<AnalyticsReport>(
          future: report,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done)
              return const Center(child: CupertinoActivityIndicator());
            if (snapshot.hasError)
              return Column(
                children: [
                  Text('统计加载失败，${snapshot.error}'),
                  TextButton(
                    onPressed: () => load(days),
                    child: const Text('重试'),
                  ),
                ],
              );
            final data = snapshot.requireData;
            final sources = data.sources.entries.toList()
              ..sort((a, b) => b.value.compareTo(a.value));
            final duration = data.medianMs;
            final wait = duration == null
                ? '—'
                : duration < 1000
                ? '< 1 秒'
                : duration < 60000
                ? '${duration ~/ 1000} 秒'
                : duration < 3600000
                ? '${(duration / 60000).toStringAsFixed(1)} 分钟'
                : '${(duration / 3600000).toStringAsFixed(1)} 小时';
            final stats = [
              (
                '活跃访客',
                data.visitors == 0 && data.unidentified > 0
                    ? '—'
                    : '${data.visitors}',
              ),
              ('请求量', '${data.requests}'),
              ('首次回复中位数', wait),
              ('访客打断', '${data.outcomes['stopped']}'),
            ];
            final index = (selected ?? data.trend.length - 1).clamp(
              0,
              data.trend.length - 1,
            );
            final bucket = data.trend[index];
            final values = data.trend
                .map((b) => visitors ? b.visitors : b.requests)
                .toList();
            final maximum = math.max(1, values.reduce(math.max));
            String label(AnalyticsBucket b) => days == 1
                ? b.start.substring(11, 16)
                : b.start.substring(5, 10);
            const muted = TextStyle(color: AppColors.muted, fontSize: 12);
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  '${data.start.substring(0, 10)} 至 ${data.asOf.substring(0, 10)} · ${data.timezone}',
                  style: muted,
                ),
                const SizedBox(height: 14),
                Wrap(
                  runSpacing: 14,
                  children: [
                    for (final (name, value) in stats)
                      FractionallySizedBox(
                        widthFactor: .5,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(name, style: muted),
                            Text(
                              value,
                              style: const TextStyle(
                                fontSize: 25,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 18),
                Card(
                  color: const Color(0xfff3f3fc),
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text(
                              '活跃趋势',
                              style: TextStyle(fontWeight: FontWeight.bold),
                            ),
                            CupertinoSlidingSegmentedControl<bool>(
                              groupValue: visitors,
                              children: const {
                                false: Text('请求'),
                                true: Text('访客'),
                              },
                              onValueChanged: (v) {
                                if (v != null) setState(() => visitors = v);
                              },
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Text(
                          '${label(bucket)}   ${values[index]} ${visitors ? '位已识别访客' : '条请求'}',
                        ),
                        const SizedBox(height: 8),
                        LayoutBuilder(
                          builder: (context, box) {
                            void pick(double x) => setState(
                              () =>
                                  selected = (x / box.maxWidth * values.length)
                                      .floor()
                                      .clamp(0, values.length - 1),
                            );
                            return Semantics(
                              label: '分时段趋势',
                              value: '${label(bucket)}，${values[index]}',
                              onIncrease: index < values.length - 1
                                  ? () => setState(() => selected = index + 1)
                                  : null,
                              onDecrease: index > 0
                                  ? () => setState(() => selected = index - 1)
                                  : null,
                              child: GestureDetector(
                                behavior: HitTestBehavior.opaque,
                                onTapDown: (d) => pick(d.localPosition.dx),
                                onHorizontalDragUpdate: (d) =>
                                    pick(d.localPosition.dx),
                                child: SizedBox(
                                  height: 88,
                                  child: Row(
                                    crossAxisAlignment: CrossAxisAlignment.end,
                                    children: [
                                      for (var i = 0; i < values.length; i++)
                                        Expanded(
                                          child: FractionallySizedBox(
                                            widthFactor: .58,
                                            child: Container(
                                              height: math.max(
                                                2.0,
                                                values[i] / maximum * 88,
                                              ),
                                              color: i == index
                                                  ? const Color(0xff5a50a0)
                                                  : const Color(0xffaaa6d8),
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(label(data.trend.first), style: muted),
                            Text(label(data.trend.last), style: muted),
                          ],
                        ),
                        if (data.requests == 0)
                          const Text('本期还没有请求。', style: muted),
                        if (visitors && bucket.unidentified > 0)
                          Text(
                            '本时段有 ${bucket.unidentified} 条消息缺少访客标识。',
                            style: muted,
                          ),
                      ],
                    ),
                  ),
                ),
                const SectionLabel('请求处理结果'),
                Card(
                  child: Column(
                    children: [
                      for (final (key, name) in [
                        ('answered', '已回答'),
                        ('stopped', '访客打断'),
                        ('pending', '待回复'),
                        ('expired', '已过期'),
                      ])
                        ListTile(
                          dense: true,
                          title: Text(name),
                          trailing: Text('${data.outcomes[key]}'),
                        ),
                    ],
                  ),
                ),
                const SectionLabel('请求来源'),
                Card(
                  child: Column(
                    children: [
                      if (sources.isEmpty)
                        const ListTile(title: Text('本期还没有请求来源。')),
                      for (final source in sources)
                        ListTile(
                          dense: true,
                          title: Text(sourceName(source.key)),
                          trailing: Text('${source.value}'),
                        ),
                    ],
                  ),
                ),
                const SectionLabel('访客构成'),
                Text(
                  '首次记录 ${data.visitors - data.returning} 位，回访 ${data.returning} 位。按发送消息的浏览器去重。',
                ),
                if (data.unidentified > 0)
                  Text(
                    '${data.unidentified} 条历史访客消息缺少标识，未参与访客去重。',
                    style: muted,
                  ),
                const SizedBox(height: 8),
                Text(
                  '首次回复取 ${data.samples} 条收到回复的请求，从发起到首段输出或整段回复计时，含自动回复。数据截至 ${data.asOf.substring(11, 19)}。',
                  style: muted,
                ),
              ],
            );
          },
        ),
      ],
    ),
  );
}
