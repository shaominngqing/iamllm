import React from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  Arrow,
  BigTitle,
  BrandMark,
  Caption,
  DeviceFrame,
  Kicker,
  Pill,
  SceneShell,
} from './components';
import {colors, githubUrl} from './theme';

const clamp = {
  extrapolateLeft: 'clamp' as const,
  extrapolateRight: 'clamp' as const,
};

const Rise: React.FC<{
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  style?: React.CSSProperties;
}> = ({children, delay = 0, distance = 34, style}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = spring({frame: frame - delay, fps, config: {damping: 16, stiffness: 110}});
  return (
    <div
      style={{
        opacity: p,
        transform: `translateY(${interpolate(p, [0, 1], [distance, 0])}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

const Banana: React.FC<{x: number; y?: number; delay: number; rotate?: number; size?: number}> = ({
  x,
  y = 558,
  delay,
  rotate = 0,
  size = 210,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = spring({frame: frame - delay, fps, config: {damping: 12, stiffness: 90}});
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 220 220"
      style={{
        position: 'absolute',
        left: x,
        top: y,
        opacity: p,
        transform: `translateY(${interpolate(p, [0, 1], [90, 0])}px) rotate(${rotate}deg) scale(${p})`,
        filter: 'drop-shadow(0 22px 24px rgba(0,0,0,.25))',
      }}
    >
      <path
        d="M45 40c18 58 56 99 126 91-20 39-62 61-103 43C31 157 17 111 31 62Z"
        fill="#F6D24A"
        stroke="#111A16"
        strokeWidth="10"
        strokeLinejoin="round"
      />
      <path
        d="M52 49c18 48 55 77 103 72"
        fill="none"
        stroke="#FFF3A2"
        strokeWidth="11"
        strokeLinecap="round"
        opacity=".85"
      />
      <path d="M34 62l-5-22 19-8 7 16Z" fill="#7A6A2A" />
    </svg>
  );
};

export const LaunchScene: React.FC = () => {
  const frame = useCurrentFrame();
  const ring = interpolate(frame, [0, 110], [0.82, 1.14], clamp);
  const sweep = interpolate(frame, [6, 88], [-580, 2160], clamp);
  return (
    <SceneShell duration={125} accent>
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            style={{
              position: 'absolute',
              width: 340 + i * 220,
              height: 340 + i * 220,
              border: `1px solid rgba(185,232,63,${0.24 - i * 0.038})`,
              borderRadius: '50%',
              transform: `scale(${ring + i * 0.03})`,
            }}
          />
        ))}
        <div
          style={{
            position: 'absolute',
            left: sweep,
            top: 0,
            bottom: 0,
            width: 260,
            transform: 'skewX(-14deg)',
            background: 'linear-gradient(90deg, transparent, rgba(185,232,63,.12), transparent)',
            filter: 'blur(24px)',
          }}
        />
        <div style={{position: 'absolute', top: 72, left: 88, right: 88, display: 'flex', justifyContent: 'space-between'}}>
          <Kicker>CloseAI MODEL RELEASE</Kicker>
          <Kicker>2026 / OPEN SOURCE</Kicker>
        </div>
        <Rise delay={10}>
          <BrandMark size={152} />
        </Rise>
        <div style={{height: 42}} />
        <BigTitle size={142} delay={18} align="center">
          地表最强大模型
        </BigTitle>
        <Rise delay={42} style={{marginTop: 24, color: colors.lime, fontSize: 32, fontWeight: 760, letterSpacing: '0.16em'}}>
          正式发布
        </Rise>
      </AbsoluteFill>
      <Caption>地表最强大模型，正式发布。</Caption>
    </SceneShell>
  );
};

export const CapabilitiesScene: React.FC = () => {
  const frame = useCurrentFrame();
  const count = Math.floor(interpolate(frame, [10, 105], [1024, 99999999], clamp));
  const stream = interpolate(frame, [70, 175], [0, 1], clamp);
  const pulse = 0.55 + Math.sin(frame / 8) * 0.35;
  const panelStyle: React.CSSProperties = {
    borderRadius: 30,
    border: '1px solid rgba(247,248,243,.14)',
    background: 'linear-gradient(145deg, rgba(255,255,255,.075), rgba(255,255,255,.025))',
    boxShadow: '0 30px 90px rgba(0,0,0,.2)',
    overflow: 'hidden',
  };
  return (
    <SceneShell duration={240}>
      <div style={{position: 'absolute', left: 88, right: 88, top: 62, display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
        <Kicker>CloseAI / MODEL CAPABILITIES</Kicker>
        <div className="mono" style={{color: '#7F8B83', fontSize: 18, letterSpacing: '.12em'}}>
          HUMAN-IN-THE-LOOP · LIVE SPEC
        </div>
      </div>

      <Rise delay={5} style={{...panelStyle, position: 'absolute', left: 84, top: 145, width: 720, height: 730}}>
        <div style={{position: 'absolute', left: 38, top: 34}}>
          <Kicker>01 / CONTEXT</Kicker>
        </div>
        <div style={{position: 'absolute', left: 38, top: 92}}>
          <div style={{fontSize: 72, fontWeight: 860, letterSpacing: '-.055em'}}>无限 Token</div>
          <div className="mono" style={{marginTop: 8, color: '#8E9992', fontSize: 22}}>
            COUNTER / {count.toLocaleString('en-US')}
          </div>
        </div>
        <div style={{position: 'absolute', left: 36, top: 230, color: colors.lime, fontSize: 226, fontWeight: 820, lineHeight: .82, letterSpacing: '-.08em'}}>
          ∞
        </div>
        <div style={{position: 'absolute', left: 38, right: 38, bottom: 38, height: 172, padding: '26px 28px', borderRadius: 24, background: 'rgba(185,232,63,.075)', border: '1px solid rgba(185,232,63,.25)'}}>
          <div style={{fontSize: 18, color: colors.lime, fontWeight: 820, letterSpacing: '.15em'}}>ENERGY / 100M TOKEN</div>
          <div style={{marginTop: 16, fontSize: 38, fontWeight: 840, letterSpacing: '-.04em'}}>两根香蕉</div>
          <Banana x={382} y={12} size={132} delay={44} rotate={-10} />
          <Banana x={494} y={21} size={132} delay={55} rotate={10} />
        </div>
      </Rise>

      <Rise delay={18} style={{...panelStyle, position: 'absolute', left: 838, top: 145, width: 996, height: 258}}>
        <div style={{position: 'absolute', left: 34, top: 28}}>
          <Kicker>02 / MULTIMODAL</Kicker>
          <div style={{marginTop: 18, fontSize: 67, fontWeight: 860, letterSpacing: '-.055em'}}>最强多模态</div>
        </div>
        <div style={{position: 'absolute', right: 32, top: 38, width: 450, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12}}>
          {[
            ['IMAGE', '图片'],
            ['FILE', '文件'],
            ['TOOL', '工具调用'],
            ['JSON', '结构化返回'],
          ].map(([en, zh], i) => (
            <div key={en} style={{height: 79, padding: '15px 17px', borderRadius: 16, background: i === 2 ? colors.lime : 'rgba(247,248,243,.055)', color: i === 2 ? colors.ink : colors.warm, border: '1px solid rgba(247,248,243,.1)'}}>
              <div className="mono" style={{fontSize: 14, opacity: .64, letterSpacing: '.12em'}}>{en}</div>
              <div style={{marginTop: 5, fontSize: 22, fontWeight: 790}}>{zh}</div>
            </div>
          ))}
        </div>
      </Rise>

      <Rise delay={32} style={{...panelStyle, position: 'absolute', left: 838, top: 437, width: 602, height: 438}}>
        <div style={{position: 'absolute', left: 34, top: 30}}>
          <Kicker>03 / STREAMING</Kicker>
          <div style={{marginTop: 18, fontSize: 49, fontWeight: 840}}>流式输出</div>
          <div style={{marginTop: 9, color: colors.lime, fontSize: 64, fontWeight: 860, lineHeight: 1.02, letterSpacing: '-.055em'}}>
            想到哪
            <br />
            发到哪
          </div>
        </div>
        <div style={{position: 'absolute', right: 35, top: 38, width: 190, height: 330, borderRadius: 22, background: '#0B100D', border: '1px solid rgba(247,248,243,.09)', padding: '27px 22px'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 9, color: colors.lime, fontSize: 15, fontWeight: 820, letterSpacing: '.12em'}}>
            <span style={{width: 10, height: 10, borderRadius: 10, background: colors.lime, opacity: pulse, boxShadow: '0 0 18px rgba(185,232,63,.7)'}} />
            STREAMING
          </div>
          {[0, 1, 2, 3, 4].map((i) => {
            const p = interpolate(stream, [i * .16, i * .16 + .28], [0, 1], clamp);
            return <div key={i} style={{marginTop: 31, height: 9, width: `${55 + i * 9}%`, borderRadius: 8, background: i === 4 ? colors.lime : '#718078', opacity: p, transform: `translateX(${(1 - p) * 25}px)`}} />;
          })}
        </div>
      </Rise>

      <Rise delay={45} style={{...panelStyle, position: 'absolute', left: 1474, top: 437, width: 360, height: 438}}>
        <div style={{position: 'absolute', left: 30, top: 30}}>
          <Kicker>04 / TTFT</Kicker>
          <div style={{marginTop: 18, fontSize: 42, fontWeight: 840}}>首字响应</div>
        </div>
        <div className="mono" style={{position: 'absolute', left: 30, top: 155, color: colors.lime, fontSize: 79, fontWeight: 850, lineHeight: .96, letterSpacing: '-.08em'}}>
          3s
          <div style={{color: '#6F7B73', fontSize: 34, margin: '13px 0 10px', letterSpacing: 0}}>—</div>
          10min
        </div>
        <div style={{position: 'absolute', left: 30, bottom: 28, color: '#7F8B83', fontSize: 16, fontWeight: 730, letterSpacing: '.1em'}}>
          RESPONSE WINDOW
        </div>
      </Rise>

      <Caption>无限 Token，最强多模态，流式输出——想到哪发到哪。首字响应 3 秒到 10 分钟。</Caption>
    </SceneShell>
  );
};

export const RevealScene: React.FC = () => {
  const frame = useCurrentFrame();
  const beam = interpolate(frame, [0, 82], [0.06, 0.32], clamp);
  return (
    <SceneShell duration={115} accent>
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
        <div style={{position: 'absolute', width: 860, height: 860, borderRadius: '50%', background: `radial-gradient(circle, rgba(185,232,63,${beam}), transparent 64%)`, filter: 'blur(12px)'}} />
        <Rise delay={3}>
          <Kicker>THE ANSWER WAS HERE ALL ALONG</Kicker>
        </Rise>
        <div style={{height: 28}} />
        <BigTitle size={148} delay={10} align="center">
          最强大模型
          <br />
          <span style={{color: colors.lime}}>就是你</span>
        </BigTitle>
      </AbsoluteFill>
      <Caption>因为最强大模型，就是你。</Caption>
    </SceneShell>
  );
};

const ServerNode: React.FC<{
  x: number;
  y: number;
  delay: number;
  label: string;
  active?: boolean;
}> = ({x, y, delay, label, active = false}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = spring({frame: frame - delay, fps, config: {damping: 15, stiffness: 100}});
  return (
    <div style={{position: 'absolute', left: x, top: y, opacity: p, transform: `scale(${interpolate(p, [0, 1], [.7, 1])})`}}>
      <div style={{width: 170, height: 112, padding: 18, borderRadius: 20, border: `1px solid ${active ? 'rgba(185,232,63,.7)' : 'rgba(17,26,22,.15)'}`, background: active ? colors.ink : 'rgba(255,255,255,.8)', boxShadow: active ? '0 22px 64px rgba(17,26,22,.20)' : '0 18px 50px rgba(17,26,22,.08)'}}>
        <div style={{display: 'flex', gap: 7, marginBottom: 16}}>
          {[0, 1, 2].map((i) => <span key={i} style={{width: 9, height: 9, borderRadius: 9, background: i === 0 ? colors.lime : active ? '#435047' : '#CDD3CF'}} />)}
        </div>
        <div style={{height: 8, width: '90%', borderRadius: 8, background: active ? 'rgba(247,248,243,.18)' : '#E4E8E5'}} />
        <div style={{height: 8, width: '62%', marginTop: 9, borderRadius: 8, background: active ? 'rgba(185,232,63,.46)' : '#D5DBD7'}} />
      </div>
      <div style={{marginTop: 10, textAlign: 'center', color: active ? colors.ink : colors.green, fontSize: 18, fontWeight: 700}}>{label}</div>
    </div>
  );
};

export const DeployScene: React.FC = () => {
  const frame = useCurrentFrame();
  const line = interpolate(frame, [38, 145], [0, 1], clamp);
  const nodes = [
    {x: 115, y: 255, label: 'HOME SERVER'},
    {x: 430, y: 600, label: 'VPS'},
    {x: 1400, y: 240, label: 'NAS'},
    {x: 1570, y: 610, label: 'CLOUD VM'},
  ];
  return (
    <SceneShell duration={210} light>
      <div style={{position: 'absolute', left: 100, top: 72}}>
        <Kicker dark>OPEN SOURCE / SELF-HOSTED</Kicker>
      </div>
      <div style={{position: 'absolute', left: 0, right: 0, top: 128}}>
        <BigTitle size={106} delay={3} align="center">
          每个人都能部署
        </BigTitle>
      </div>
      <svg width="1920" height="1080" style={{position: 'absolute', inset: 0}}>
        {nodes.map((n) => (
          <line key={n.label} x1={n.x + 85} y1={n.y + 56} x2="960" y2="635" stroke="rgba(82,102,232,.35)" strokeWidth="3" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - line} />
        ))}
      </svg>
      {nodes.map((node, i) => <ServerNode key={node.label} {...node} delay={25 + i * 13} />)}
      <ServerNode x={835} y={500} delay={16} label="YOUR CloseAI" active />
      <div style={{position: 'absolute', left: 520, right: 520, top: 804, display: 'flex', gap: 16, justifyContent: 'center'}}>
        <Pill dark delay={80}>开源</Pill>
        <Pill dark delay={90}>自托管</Pill>
        <Pill dark delay={100}>标准模型 API</Pill>
        <Pill lime delay={110}>数据属于你</Pill>
      </div>
      <Caption>CloseAI 开源、自托管。任何人都能把自己部署成标准模型 API。</Caption>
    </SceneShell>
  );
};

export const ProtocolScene: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const screen = spring({frame: frame - 10, fps, config: {damping: 16, stiffness: 92}});
  const panel = spring({frame: frame - 30, fps, config: {damping: 16, stiffness: 100}});
  return (
    <SceneShell duration={240}>
      <div style={{position: 'absolute', left: 100, top: 72}}>
        <Kicker>CONNECT / DROP-IN COMPATIBILITY</Kicker>
      </div>
      <div style={{position: 'absolute', left: 100, top: 128}}>
        <BigTitle size={76} delay={3}>
          主流客户端，换个地址就能接入
        </BigTitle>
      </div>
      <DeviceFrame
        type="desktop"
        src="web-connect.jpg"
        style={{
          position: 'absolute',
          left: 96,
          top: 300,
          width: 1130,
          height: 636,
          opacity: screen,
          transform: `translateY(${interpolate(screen, [0, 1], [52, 0])}px)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: 94,
          top: 322,
          width: 535,
          padding: '34px 36px',
          borderRadius: 30,
          border: '1px solid rgba(185,232,63,.34)',
          background: 'rgba(255,255,255,.06)',
          boxShadow: '0 30px 90px rgba(0,0,0,.25)',
          opacity: panel,
          transform: `translateX(${interpolate(panel, [0, 1], [55, 0])}px)`,
        }}
      >
        <Kicker>SUPPORTED</Kicker>
        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 24}}>
          {['OpenAI', 'Anthropic', 'Gemini', 'OpenCode'].map((name, i) => (
            <div key={name} style={{padding: '17px 18px', borderRadius: 15, background: i === 3 ? 'rgba(185,232,63,.12)' : 'rgba(247,248,243,.06)', border: '1px solid rgba(247,248,243,.1)', fontSize: 23, fontWeight: 780}}>
              {name}
            </div>
          ))}
        </div>
        <div className="mono" style={{marginTop: 24, padding: '22px', borderRadius: 16, background: '#0B100D', color: '#DCE9B3', fontSize: 18, lineHeight: 1.8}}>
          BASE_URL = https://you.example
          <br />
          API_KEY&nbsp; = sk-••••••••
          <br />
          MODEL&nbsp;&nbsp;&nbsp; = iam-human
        </div>
        <div style={{marginTop: 21, color: '#A8B2AC', fontSize: 21, lineHeight: 1.5}}>
          原客户端不用改，配置地址与密钥即可。
        </div>
      </div>
      <Caption>兼容 OpenAI、Anthropic 和 Gemini。换个地址和 Key，现成客户端直接接入。</Caption>
    </SceneShell>
  );
};

export const ProductTourScene: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const playground = spring({frame: frame - 5, fps, config: {damping: 16, stiffness: 90}});
  const inbox = spring({frame: frame - 42, fps, config: {damping: 16, stiffness: 100}});
  const flow = interpolate(frame, [42, 95], [0, 1], clamp);
  return (
    <SceneShell duration={150} light>
      <div style={{position: 'absolute', left: 94, top: 64}}>
        <Kicker dark>PLAYGROUND → INBOX</Kicker>
      </div>
      <div style={{position: 'absolute', left: 92, top: 112}}>
        <BigTitle size={78} delay={2}>
          从提问到后台，一步到位
        </BigTitle>
      </div>
      <DeviceFrame
        type="desktop"
        src="web-playground.jpg"
        style={{
          position: 'absolute',
          left: 92,
          top: 308,
          width: 1090,
          height: 613,
          opacity: playground,
          transform: `translateY(${interpolate(playground, [0, 1], [52, 0])}px)`,
        }}
      />
      <DeviceFrame
        type="desktop"
        src="web-inbox.jpg"
        style={{
          position: 'absolute',
          right: 88,
          top: 390,
          width: 770,
          height: 433,
          opacity: inbox,
          transform: `translateX(${interpolate(inbox, [0, 1], [90, 0])}px) rotate(1.4deg)`,
        }}
      />
      <div style={{position: 'absolute', left: 936, top: 334, width: 315, height: 65}}>
        <Arrow x={0} y={0} width={315} progress={flow} color={colors.violet} />
      </div>
      <div style={{position: 'absolute', left: 126, top: 830}}>
        <Pill dark delay={28}>① Playground 发问</Pill>
      </div>
      <div style={{position: 'absolute', right: 130, top: 835}}>
        <Pill lime delay={78}>② 进入会话队列</Pill>
      </div>
      <Caption>从 Playground 发问，请求立刻进入后台会话。</Caption>
    </SceneShell>
  );
};

export const WorkflowScene: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const desktop = spring({frame: frame - 4, fps, config: {damping: 16, stiffness: 90}});
  const phone = spring({frame: frame - 34, fps, config: {damping: 15, stiffness: 100}});
  const stream = interpolate(frame, [60, 128], [0, 1], clamp);
  return (
    <SceneShell duration={205} light>
      <div style={{position: 'absolute', left: 94, top: 66}}>
        <Kicker dark>WEB + MOBILE / LIVE STREAMING</Kicker>
      </div>
      <div style={{position: 'absolute', left: 92, top: 112}}>
        <BigTitle size={82} delay={2}>
          请求进入后台
          <br />
          你来接手回答
        </BigTitle>
      </div>
      <DeviceFrame
        type="desktop"
        src="web-inbox.jpg"
        style={{
          position: 'absolute',
          left: 92,
          top: 335,
          width: 1135,
          height: 586,
          opacity: desktop,
          transform: `translateY(${interpolate(desktop, [0, 1], [54, 0])}px) rotateX(1deg)`,
        }}
      />
      <DeviceFrame
        type="phone"
        src="mobile-conversation.png"
        style={{
          position: 'absolute',
          right: 115,
          top: 190,
          width: 370,
          height: 720,
          opacity: phone,
          transform: `translateY(${interpolate(phone, [0, 1], [90, 0])}px) rotate(2deg)`,
        }}
      />
      <div style={{position: 'absolute', left: 1135, top: 523, width: 380, height: 150}}>
        {[0, 1, 2].map((i) => {
          const p = interpolate(stream, [i * 0.22, i * 0.22 + 0.35], [0, 1], clamp);
          return (
            <div key={i} style={{height: 13, width: 90 + i * 45, marginTop: 16, marginLeft: i * 15, borderRadius: 12, background: i === 2 ? colors.lime : colors.violet, opacity: p, transform: `translateX(${(1 - p) * 55}px)`}} />
          );
        })}
      </div>
      <div style={{position: 'absolute', right: 555, top: 812, display: 'flex', gap: 12}}>
        <Pill dark delay={58}>网页接手</Pill>
        <Pill dark delay={70}>手机回复</Pill>
        <Pill lime delay={82}>SSE 实时流回</Pill>
      </div>
      <Caption>网页或手机都能接手。逐段回复，答案实时流回客户端。</Caption>
    </SceneShell>
  );
};

export const OperationsScene: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const boot = interpolate(frame, [55, 110], [0, 1], clamp);
  const phones = [
    {src: 'mobile-inbox.png', label: '会话队列'},
    {src: 'mobile-automation.png', label: '自动回复'},
    {src: 'mobile-keys.png', label: '密钥管理'},
  ];
  return (
    <SceneShell duration={220} light>
      <div style={{position: 'absolute', left: 96, top: 70}}>
        <Kicker dark>ADMIN / MOBILE OPERATIONS</Kicker>
      </div>
      <div style={{position: 'absolute', left: 96, top: 130}}>
        <BigTitle size={78}>后台管理，手机也能接力</BigTitle>
      </div>
      <div style={{position: 'absolute', left: 96, top: 300, display: 'flex', gap: 32}}>
        {phones.map((phone, i) => {
          const p = spring({frame: frame - 10 - i * 14, fps, config: {damping: 16, stiffness: 96}});
          return (
            <div key={phone.src} style={{width: 282, opacity: p, transform: `translateY(${interpolate(p, [0, 1], [58, 0])}px)`}}>
              <DeviceFrame type="phone" src={phone.src} style={{width: 282, height: 612}} />
              <div style={{marginTop: 14, textAlign: 'center', fontSize: 23, color: colors.green, fontWeight: 780}}>{phone.label}</div>
            </div>
          );
        })}
      </div>
      <div style={{position: 'absolute', right: 94, top: 336, width: 650, padding: '34px', borderRadius: 28, background: 'rgba(255,255,255,.82)', border: '1px solid rgba(17,26,22,.12)', boxShadow: '0 24px 72px rgba(17,26,22,.11)'}}>
        <Kicker dark>ONE SERVER, FULL CONTROL</Kicker>
        <div style={{marginTop: 26, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14}}>
          {['自动回复', '工具调用', '密钥限额', '设备管理'].map((item, i) => (
            <div key={item} style={{padding: '20px 18px', borderRadius: 17, color: i === 1 ? colors.warm : colors.ink, background: i === 1 ? colors.ink : '#EEF1EA', fontSize: 25, fontWeight: 800}}>
              {item}
            </div>
          ))}
        </div>
        <div style={{marginTop: 24, height: 118, borderRadius: 20, background: colors.ink, color: colors.warm, display: 'flex', alignItems: 'center', padding: '0 24px'}}>
          <div className="mono" style={{fontSize: 20, color: '#B7C2BA'}}>$ docker compose up -d</div>
          <div style={{marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10, color: colors.lime, fontSize: 17, fontWeight: 800, letterSpacing: '.1em'}}>
            <span style={{width: 12, height: 12, borderRadius: 12, background: colors.lime, boxShadow: `0 0 ${24 * boot}px rgba(185,232,63,.75)`, opacity: boot}} />
            ONLINE
          </div>
        </div>
      </div>
      <Caption>自动回复、工具调用、密钥限额、设备管理，一台服务器就能运行。</Caption>
    </SceneShell>
  );
};

export const FinaleScene: React.FC = () => {
  const frame = useCurrentFrame();
  const end = interpolate(frame, [34, 66], [0, 1], clamp);
  const roadmapOpacity = interpolate(frame, [0, 28, 58], [1, 1, 0], clamp);
  const chips = ['首次启动向导', '系统通知', '备份恢复', '兼容矩阵', '更多需求…'];
  return (
    <SceneShell duration={190}>
      <div style={{position: 'absolute', inset: 0, opacity: roadmapOpacity}}>
        <div style={{position: 'absolute', left: 100, top: 72}}>
          <Kicker>ROADMAP / IN DEVELOPMENT</Kicker>
        </div>
        <div style={{position: 'absolute', left: 100, top: 160}}>
          <BigTitle size={104}>新的需求，还在持续开发</BigTitle>
        </div>
        <div style={{position: 'absolute', left: 105, top: 390, display: 'flex', gap: 18, flexWrap: 'wrap', width: 1500}}>
          {chips.map((chip, i) => <Pill key={chip} delay={10 + i * 7} lime={i === chips.length - 1}>{chip}</Pill>)}
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          gridTemplateColumns: '1fr 410px',
          alignItems: 'center',
          gap: 100,
          padding: '78px 150px 124px',
          opacity: end,
          transform: `scale(${interpolate(end, [0, 1], [.96, 1])})`,
        }}
      >
        <div>
          <div style={{display: 'flex', alignItems: 'center', gap: 28}}>
            <BrandMark size={126} />
            <div>
              <div style={{fontSize: 70, fontWeight: 860, letterSpacing: '-.055em'}}>CloseAI</div>
              <div style={{marginTop: 4, color: colors.lime, fontSize: 17, fontWeight: 820, letterSpacing: '.2em'}}>
                I AM THE LANGUAGE MODEL
              </div>
            </div>
          </div>
          <div style={{fontSize: 58, fontWeight: 840, letterSpacing: '-.045em', marginTop: 46}}>
            最强大模型，<span style={{color: colors.lime}}>就是你。</span>
          </div>
          <div className="mono" style={{display: 'inline-flex', marginTop: 48, padding: '19px 24px', borderRadius: 16, background: 'rgba(255,255,255,.07)', border: '1px solid rgba(247,248,243,.13)', color: colors.warm, fontSize: 27}}>
            {githubUrl.replace('https://', '')}
          </div>
          <div style={{marginTop: 24, color: '#8C9890', fontSize: 20, fontWeight: 650, letterSpacing: '.08em'}}>
            OPEN SOURCE · SELF-HOSTED · CONTRIBUTIONS WELCOME
          </div>
        </div>
        <div style={{width: 360, height: 424, padding: 22, borderRadius: 30, background: colors.warm, color: colors.ink, boxShadow: '0 36px 100px rgba(0,0,0,.35)'}}>
          <Img src={staticFile('github-qr.png')} style={{width: 316, height: 316, objectFit: 'contain'}} />
          <div style={{textAlign: 'center', fontSize: 22, fontWeight: 820, marginTop: 14}}>扫码查看 GitHub</div>
          <div style={{textAlign: 'center', fontSize: 16, color: colors.green, marginTop: 5}}>部署 · 文档 · Issue · PR</div>
        </div>
      </div>
      <div style={{position: 'absolute', left: 0, right: 0, bottom: 28, textAlign: 'center', color: '#718078', fontSize: 17, letterSpacing: '.08em', opacity: end}}>
        特别声明：本模型禁止参加各种跑分测试。它可能质疑题目，导致成绩无法复现。
      </div>
      {frame < 60 && <Caption>持续开发，欢迎参与。</Caption>}
    </SceneShell>
  );
};
