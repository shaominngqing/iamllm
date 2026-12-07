import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { Analytics } from "../types";
import { Icon, sourceLabel } from "../ui";
import "./analytics.css";

const periods = [[1, "今天"], [7, "近 7 天"], [30, "近 30 天"]] as const;
const outcomes = [
  ["answered", "已回答", "#587669"], ["stopped", "访客打断", "#b77141"],
  ["pending", "待回复", "#6760b5"], ["expired", "已过期", "#8a9291"],
] as const;
const number = new Intl.NumberFormat("zh-CN");
const format = (n: number) => number.format(n);
const percent = (n: number, total: number) => total ? `${Math.round(n * 100 / total)}%` : "—";
function duration(ms: number | null) {
  if (ms === null) return "—";
  if (ms < 1000) return "< 1 秒";
  if (ms < 60000) return `${Math.floor(ms / 1000)} 秒`;
  if (ms < 3600000) return `${+(ms / 60000).toFixed(1)} 分钟`;
  return `${+(ms / 3600000).toFixed(1)} 小时`;
}

export function AnalyticsPage() {
  const [days, setDays] = useState(7);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.request<Analytics>(`/admin/api/v1/analytics?days=${days}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message || "无法加载数据"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [days, version]);
  const current = data?.days === days ? data : null;
  const range = current && (days === 1 ? current.start.slice(0,10) : current.start.slice(0,10) + " 至 " + current.as_of.slice(0,10));
  return <section className="page analyticsPage">
    <header className="analyticsHead">
      <div><h1>数据看板</h1><p>{range || "访客、请求与回复表现"}{current && <> · {current.timezone}</>}</p></div>
      <div className="analyticsControls"><div className="analyticsSwitch" role="group" aria-label="统计范围">{periods.map(([value,label]) =>
        <button key={value} aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}</div>
        <button className="analyticsRefresh" disabled={loading} aria-label="刷新统计" title="刷新统计" onClick={() => setVersion(v=>v+1)}><Icon name="refresh"/></button>
      </div>
    </header>
    {error && <div className="analyticsError" role="alert">{error} <button onClick={()=>setVersion(v=>v+1)}>重试</button></div>}
    {!current && loading && <p role="status">正在加载统计…</p>}
    {current && <Dashboard key={days} data={current}/>}
  </section>;
}

function Dashboard({data}: {data: Analytics}) {
  const [metric, setMetric] = useState<"requests" | "visitors">("requests");
  const [chosen, setChosen] = useState<number | null>(null);
  const chart = useRef<HTMLDivElement>(null);
  const guest = data.sources.guest_chat || 0;
  const unknown = data.unidentified_guest_requests;
  const max = Math.max(1, ...data.trend.map(point=>point[metric]));
  const ceiling = max === 1 ? 2 : Math.ceil(max / 2) * 2;
  const index = Math.min(chosen ?? data.trend.length-1, data.trend.length-1);
  const active = data.trend[index];
  const label = (start: string) => data.days === 1 ? start.slice(11,16) : start.slice(5,10).replace("-","/");
  const sources = Object.entries(data.sources).sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0]));
  const stats = [
    ["活跃访客", !data.visitors && unknown ? "—" : format(data.visitors), "发送过消息的去重浏览器"],
    ["请求量", format(data.requests), `网页访客发来 ${format(guest)} 条`],
    ["首次回复中位数", duration(data.median_first_reply_ms), `${format(data.first_reply_samples)} 条收到首次回复`],
    ["访客打断", format(data.outcomes.stopped), guest ? `占网页访客请求的 ${percent(data.outcomes.stopped,guest)}` : "本期暂无网页访客请求"],
  ];
  return <>
    <dl className="analyticsMetrics">{stats.map(([name,value,foot])=><div key={name}><dt>{name}</dt><dd>{value}</dd><small>{foot}</small></div>)}</dl>
    <div className="analyticsGrid">
      <section className="analyticsPlot">
        <div className="analyticsPanelHead"><h2>活跃趋势</h2><div className="analyticsSwitch small" role="group" aria-label="趋势指标">
          <button aria-pressed={metric==="requests"} onClick={()=>setMetric("requests")}>请求</button>
          <button aria-pressed={metric==="visitors"} onClick={()=>setMetric("visitors")}>访客</button>
        </div></div>
        <div className="analyticsReadout"><span>{label(active.start)}</span><b>{format(active[metric])}</b>{metric==="requests" ? "条请求" : "位已识别访客"}
          {metric==="visitors" && active.unidentified_guest_requests>0 && <small>{format(active.unidentified_guest_requests)} 条历史请求缺少标识</small>}
        </div>
        <div className="analyticsChart"><div className="analyticsAxis" aria-hidden="true"><span>{format(ceiling)}</span><span>{format(ceiling/2)}</span><span>0</span></div>
          <div className="analyticsBars" ref={chart} role="group" aria-label="分时段趋势，使用左右方向键选择">{data.trend.map((p,i)=><button
            key={p.start} aria-label={`${label(p.start)}，${p[metric]} ${metric==="requests" ? "条请求" : "位已识别访客"}`}
            tabIndex={i===index ? 0 : -1} aria-pressed={i===index}
            onFocus={()=>setChosen(i)} onMouseEnter={()=>setChosen(i)} onClick={()=>setChosen(i)}
            onKeyDown={e=>{
              if (e.key!=="ArrowRight" && e.key!=="ArrowLeft") return;
              e.preventDefault();
              const next=Math.max(0,Math.min(data.trend.length-1,i+(e.key==="ArrowRight" ? 1 : -1)));
              chart.current?.querySelectorAll("button")[next]?.focus();
            }}><i style={{height:`${100*p[metric]/ceiling}%`}}/></button>)}</div>
        </div>
        <div className="analyticsTicks" aria-hidden="true">{data.trend.map((p,i)=><span key={p.start}>{i===0 || i===data.trend.length-1 || (data.trend.length>5 && i%Math.ceil((data.trend.length-1)/4)===0 && i<data.trend.length-2) ? label(p.start) : ""}</span>)}</div>
        <p className="analyticsNote">{!data.requests ? "本期还没有请求。" : data.days===1 ? "按请求发起小时统计。" : "按请求发起日期统计，访客在每天内去重。"}</p>
      </section>
      <section className="analyticsPanel outcomes"><h2>请求处理结果</h2>
        <div className="analyticsBand" aria-hidden="true">{outcomes.map(([key,,color])=>data.outcomes[key]>0 && <i key={key} style={{flex:data.outcomes[key],background:color}}/>)}</div>
        <ul className="analyticsList">{outcomes.map(([key,name,color])=><li key={key}><span><i style={{background:color}}/>{name}</span><b>{format(data.outcomes[key])}</b><small>{percent(data.outcomes[key],data.requests)}</small></li>)}</ul>
      </section>
      <section className="analyticsPanel"><h2>请求来源</h2>{sources.length ? <ul className="analyticsSources">{sources.map(([source,count])=><li key={source}><span>{sourceLabel(source)}</span><div aria-hidden="true"><i style={{width:percent(count,data.requests)}}/></div><b>{format(count)}</b><small>{percent(count,data.requests)}</small></li>)}</ul> : <p className="analyticsNote">本期还没有请求来源。</p>}</section>
      <section className="analyticsPanel visitors"><h2>访客构成</h2><dl><div><dt>首次记录</dt><dd>{format(data.visitors-data.returning_visitors)}</dd></div><div><dt>回访</dt><dd>{format(data.returning_visitors)}</dd></div></dl>
        <p className="analyticsNote">回访指本期之前已有发送记录的浏览器。{unknown>0 && <>本期有 {format(unknown)} 条历史访客消息缺少标识，未参与访客去重。</>}</p></section>
    </div>
    <footer>首次回复按请求发起到首段输出或整段回复的时间计算，含自动回复。数据截至 {data.as_of.slice(11,19)}。</footer>
  </>;
}
