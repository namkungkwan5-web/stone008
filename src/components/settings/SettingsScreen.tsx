import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Check,
  Cpu,
  FileText,
  Gamepad2,
  Globe,
  Keyboard,
  Lock,
  Monitor,
  Moon,
  Palette,
  Rabbit,
  Sliders,
  Sparkles,
  Type,
  Video,
  Zap,
} from "lucide-react";
import { useApp } from "../../state/store";
import { Dialog, Field, Slider, Switch } from "../common";
import { DEFAULT_MAPPING, PRIMARY_COLORS } from "../../lib/settings";
import { GAME_TYPES, type AppSettings, type PadButton, type SettingsPatch, type WebGLMode } from "../../lib/types";

type Target = string | null;

function Row({ icon, title, desc, ctrl, badge }: { icon?: ReactNode; title: ReactNode; desc?: ReactNode; ctrl?: ReactNode; badge?: ReactNode }) {
  return (
    <div className="setting-row">
      {icon && <span className="s-ic">{icon}</span>}
      <div className="s-body">
        <div className="s-title">
          {title}
          {badge}
        </div>
        {desc && <div className="s-desc">{desc}</div>}
      </div>
      {ctrl && <div className="s-ctrl">{ctrl}</div>}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="settings-group">
      <h3>{title}</h3>
      <div className="settings-card">{children}</div>
    </div>
  );
}

function Select<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <select className="subselect" value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

const KEY_LABELS: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  ShiftLeft: "L-Shift",
  ShiftRight: "R-Shift",
  ControlLeft: "L-Ctrl",
  ControlRight: "R-Ctrl",
  AltLeft: "L-Alt",
  AltRight: "R-Alt",
  Enter: "Enter",
  Escape: "Esc",
  Space: "Space",
  Backspace: "Backspace",
  Tab: "Tab",
  NumpadEnter: "Num Enter",
  Numpad0: "Num 0",
  NumpadDecimal: "Num .",
};

export function keyLabel(code: string) {
  if (!code) return "-";
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return code;
}

const PAD_ROWS: { id: PadButton; label: string; hint: string }[] = [
  { id: "a", label: "A 버튼", hint: "RPG Maker 결정 (기본 Z)" },
  { id: "b", label: "B 버튼", hint: "RPG Maker 취소 (기본 X)" },
  { id: "c", label: "C 버튼", hint: "메뉴 / 대시 (기본 C, Shift)" },
  { id: "x", label: "X 버튼", hint: "대시 (기본 Shift)" },
  { id: "y", label: "Y 버튼", hint: "Page Up (기본 A)" },
  { id: "z", label: "Z 버튼", hint: "Page Down (기본 S)" },
  { id: "l", label: "L 버튼", hint: "이전 장면 (기본 Q)" },
  { id: "r", label: "R 버튼", hint: "다음 장면 (기본 W)" },
  { id: "start", label: "시작", hint: "메뉴 (기본 Enter)" },
  { id: "select", label: "선택", hint: "취소/메뉴 (기본 Esc)" },
];

function LockPasswordDialog({ current, onClose, onSave }: { current: string; onClose: () => void; onSave: (pw: string) => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [old, setOld] = useState("");
  const err = current && old !== current ? "기존 암호가 다릅니다." : a.length < 4 ? "4자 이상 입력하세요." : a !== b ? "암호가 일치하지 않습니다." : "";
  return (
    <Dialog
      title="잠금 암호 설정"
      icon={<Lock size={20} />}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="text-btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="text-btn filled" disabled={!!err} onClick={() => onSave(a)}>
            저장
          </button>
        </>
      }
    >
      {current && (
        <label className="field">
          <span>기존 암호</span>
          <input type="password" value={old} autoFocus onChange={(e) => setOld(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        </label>
      )}
      <label className="field">
        <span>새 암호</span>
        <input type="password" value={a} autoFocus={!current} onChange={(e) => setA(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      </label>
      <label className="field">
        <span>새 암호 확인</span>
        <input type="password" value={b} onChange={(e) => setB(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      </label>
      <p style={{ fontSize: 12.5, color: "var(--error)", minHeight: 18 }}>{(a || b) && err}</p>
    </Dialog>
  );
}

function MappingRecorder({ code, onChange, onClose }: { code: string; onChange: (c: string) => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") return onClose();
      if (e.repeat) return;
      onChange(e.code);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onChange, onClose]);
  return (
    <Dialog title="키 지정" onClose={onClose}>
      <p style={{ margin: 0, textAlign: "center", padding: "18px 0" }}>
        키보드 또는 게임패드에서 <b>새로 사용할 키</b>를 누르세요.
        <br />
        <small style={{ color: "var(--on-surface-variant)" }}>현재: {keyLabel(code)} · Esc 취소</small>
      </p>
    </Dialog>
  );
}

export function SettingsScreen({ initialGameId }: { initialGameId?: string | null }) {
  const { games, settings: global, updateSettings, saveGame, closeDialog } = useApp();
  const [target, setTarget] = useState<Target>(initialGameId ?? null);
  const game = target ? games.find((g) => g.id === target) : undefined;
  const s: AppSettings = game ? merge(game) : global;
  const [pwOpen, setPwOpen] = useState(false);
  const [recording, setRecording] = useState<PadButton | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // 대상이 바뀌면 게임이 삭제되었을 때 전역으로 복귀
  useEffect(() => {
    if (target && !games.find((g) => g.id === target)) setTarget(null);
  }, [games, target]);

  const set = (patch: SettingsPatch) => updateSettings(patch, target);

  const resetGame = async () => {
    if (!game) return;
    await saveGame({ ...game, settings: undefined, updatedAt: Date.now() });
  };

  const unsupportedBadge = <span className="badge">웹 미지원</span>;

  return (
    <div className="settings-page" ref={rootRef} style={{ position: "fixed", inset: 0, zIndex: 600, overflowY: "auto", background: "var(--surface)", animation: "panelIn 200ms var(--ease-emph)" }}>
      <div className="player-head" style={{ position: "sticky", top: 0, zIndex: 30, display: "flex", alignItems: "center", gap: 6, padding: "10px 8px", background: "var(--surface)", borderBottom: "1px solid var(--outline-variant)" }}>
        <button type="button" className="icon-btn ripple-host" aria-label="뒤로" onClick={closeDialog}>
          <ArrowLeft size={22} />
        </button>
        <h1 style={{ fontSize: 20, margin: "0 8px", fontWeight: 500 }}>설정</h1>
      </div>
      <div style={{ padding: "10px 24px 4px" }}>
        <label className="field" style={{ marginTop: 6 }}>
          <span>설정 대상</span>
          <select value={target ?? ""} onChange={(e) => setTarget(e.target.value || null)} style={{ height: 48, borderRadius: 12, border: "1px solid var(--outline)", background: "var(--surface-container)", color: "var(--on-surface)", padding: "0 12px", fontSize: 15 }}>
            <option value="">전역 설정 (모든 게임)</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
                {g.settings ? " (사용자 지정)" : ""}
              </option>
            ))}
          </select>
        </label>
        {game && (
          <p style={{ fontSize: 12.5, color: "var(--on-surface-variant)", margin: "4px 0 0" }}>
            {game.settings ? "이 게임에만 적용되는 사용자 지정 설정입니다." : "값을 바꾸면 이 게임 전용 설정으로 저장됩니다."}{" "}
            {game.settings && (
              <button type="button" className="text-btn" style={{ height: 28, padding: "0 10px" }} onClick={resetGame}>
                전역 설정 사용
              </button>
            )}
          </p>
        )}
      </div>

      <Group title="앱">
        <Row
          icon={<Palette size={20} />}
          title="테마"
          desc="시스템, 벽지, 주간, 야간, AMOLED(순수 검정) 중 선택"
          ctrl={
            <Select
              value={s.theme}
              onChange={(v) => set({ theme: v })}
              options={[
                ["system", "시스템"],
                ["wallpaper", "벽지"],
                ["day", "주간"],
                ["night", "야간"],
                ["amoled", "AMOLED"],
              ]}
            />
          }
        />
        <div style={{ borderBottom: "1px solid var(--outline-variant)" }}>
          <Row icon={<Sparkles size={20} />} title="기본 색상" desc="Material You 스타일 강조 색상" />
          <div className="color-swatches">
            {PRIMARY_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                className={"swatch ripple-host" + (s.primaryColor.toLowerCase() === c.value.toLowerCase() ? " on" : "")}
                style={{ background: c.value }}
                title={c.name}
                aria-label={c.name}
                onClick={() => set({ primaryColor: c.value })}
              />
            ))}
          </div>
        </div>
        <Row
          icon={<Zap size={20} />}
          title="게임 자동 종료"
          desc="입력이 없을 때 게임을 종료"
          ctrl={
            <>
              {s.autoCloseGames && (
                <Select
                  value={String(s.autoCloseMinutes)}
                  onChange={(v) => set({ autoCloseMinutes: Number(v) })}
                  options={[
                    ["5", "5분"],
                    ["10", "10분"],
                    ["30", "30분"],
                    ["60", "1시간"],
                  ]}
                />
              )}
              <Switch label="게임 자동 종료" on={s.autoCloseGames} onChange={(v) => set({ autoCloseGames: v })} />
            </>
          }
        />
        <Row icon={<Cpu size={20} />} title="치트 사용" desc="플레이어 메뉴의 치트 패널 표시 (변수, 스위치, 골드, 아이템)" ctrl={<Switch label="치트 사용" on={s.enableCheats} onChange={(v) => set({ enableCheats: v })} />} />
        <Row
          icon={<Lock size={20} />}
          title="잠금 화면"
          desc={s.lockPassword ? "앱을 열 때 암호를 요구합니다" : "암호를 먼저 설정하세요"}
          ctrl={
            <>
              <button type="button" className="text-btn" onClick={() => setPwOpen(true)}>
                {s.lockPassword ? "암호 변경" : "암호 설정"}
              </button>
              <Switch
                label="잠금 화면"
                on={s.lockScreen}
                disabled={!s.lockPassword}
                onChange={(v) => set({ lockScreen: v })}
              />
            </>
          }
        />
        <Row icon={<Sliders size={20} />} title="실험적 기능" desc="불안정한 기능(게임 내 JavaScript 실행, 외부 모듈 등) 허용" ctrl={<Switch label="실험적 기능" on={s.experimental} onChange={(v) => set({ experimental: v })} />} />
        <Row icon={<Video size={20} />} title="콘텐츠 필터" desc="선정적인 이미지 파일을 흐리게 처리 (MV/MZ, HTML)" ctrl={<Switch label="콘텐츠 필터" on={s.contentFilter} onChange={(v) => set({ contentFilter: v })} />} />
        <Row
          icon={<Monitor size={20} />}
          title="레이아웃"
          desc="게임 라이브러리 표시 방식"
          ctrl={
            <>
              <Select
                value={s.layout}
                onChange={(v) => set({ layout: v })}
                options={[
                  ["grid_small", "작은 그리드"],
                  ["grid_large", "큰 그리드"],
                  ["list", "목록"],
                ]}
              />
            </>
          }
        />
        <Row icon={<Moon size={20} />} title="애니메이션 끄기" ctrl={<Switch label="애니메이션 끄기" on={s.disableAnimations} onChange={(v) => set({ disableAnimations: v })} />} />
      </Group>

      <Group title="게임패드">
        <Row icon={<Gamepad2 size={20} />} title="가상 게임패드 숨기기" desc="물리 키보드/블루투스 컨트롤러만 사용할 때" ctrl={<Switch label="가상 게임패드 숨기기" on={s.gamepad.hidden} onChange={(v) => set({ gamepad: { hidden: v } })} />} />
        <Row icon={<Keyboard size={20} />} title="대각선 이동" desc="방향키 두 개를 동시에 누를 수 있게 합니다" ctrl={<Switch label="대각선 이동" on={s.gamepad.diagonal} onChange={(v) => set({ gamepad: { diagonal: v } })} />} />
        <Row icon={<Gamepad2 size={20} />} title="AB 버튼 위치 교환" ctrl={<Switch label="AB 버튼 위치 교환" on={s.gamepad.swapButtons} onChange={(v) => set({ gamepad: { swapButtons: v } })} />} />
        <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--outline-variant)" }}>
          <div style={{ fontSize: 15, marginBottom: 6 }}>버튼 불투명도</div>
          <Slider
            min={10}
            max={100}
            step={5}
            value={s.gamepad.opacity}
            format={(v) => `${v}%`}
            onChange={(v) => set({ gamepad: { opacity: v } })}
          />
        </div>
        <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--outline-variant)" }}>
          <div style={{ fontSize: 15, marginBottom: 6 }}>버튼 크기</div>
          <Slider min={70} max={130} step={5} value={s.gamepad.size} format={(v) => `${v}%`} onChange={(v) => set({ gamepad: { size: v } })} />
        </div>
        {PAD_ROWS.map((p) => (
          <Row
            key={p.id}
            title={p.label}
            desc={p.hint}
            ctrl={
              <button type="button" className="text-btn outline" style={{ minWidth: 92 }} onClick={() => setRecording(p.id)}>
                {keyLabel(s.gamepad.mapping[p.id])}
              </button>
            }
          />
        ))}
        <Row
          title="방향키 키 매핑"
          desc={["up", "down", "left", "right"].map((d) => `${({ up: "↑", down: "↓", left: "←", right: "→" } as const)[d as "up"]} ${keyLabel(s.gamepad.mapping[d as PadButton])}`).join("  ")}
          ctrl={
            <button
              type="button"
              className="text-btn"
              onClick={() => set({ gamepad: { mapping: { ...DEFAULT_MAPPING } } })}
            >
              기본값 복원
            </button>
          }
        />
      </Group>

      <Group title="HTML">
        <Row icon={<Globe size={20} />} title="HTTP 서버 사용" desc="게임 파일을 HTTP 서버 경로(/__joi/...)로 제공합니다. 끄면 fetch/XHR이 실패할 수 있습니다" ctrl={<Switch label="HTTP 서버 사용" on={s.html.useHttpServer} onChange={(v) => set({ html: { useHttpServer: v } })} />} />
        <Row icon={<Cpu size={20} />} title="NW.js API 사용" desc="window.nw, window.NWJSApi, require('nw.gui') 제공" ctrl={<Switch label="NW.js API 사용" on={s.html.nwjsApi} onChange={(v) => set({ html: { nwjsApi: v } })} />} />
        <Row
          icon={<Sparkles size={20} />}
          title="WebGL"
          desc="자동: 기기 성능에 따라 선택"
          ctrl={
            <Select<WebGLMode>
              value={s.html.webgl}
              onChange={(v) => set({ html: { webgl: v } })}
              options={[
                ["auto", "자동"],
                ["on", "사용"],
                ["off", "사용 안 함"],
              ]}
            />
          }
        />
        <Row icon={<Monitor size={20} />} title="데스크톱 모드" desc="모바일 UI 대신 데스크톱 화면 크기(1280x720) 기준으로 표시" ctrl={<Switch label="데스크톱 모드" on={s.html.desktopMode} onChange={(v) => set({ html: { desktopMode: v } })} />} />
        <Row icon={<FileText size={20} />} title="외부 모듈 허용" desc="require()로 게임 폴더의 node 모듈 로드 허용 (실험적 기능 필요)" ctrl={<Switch label="외부 모듈 허용" disabled={!s.experimental} on={s.html.externalModules} onChange={(v) => set({ html: { externalModules: v } })} />} />
      </Group>

      <Group title="RPG Maker MV / MZ">
        <Row icon={<FileText size={20} />} title="디버그 로그" desc="게임 콘솔 로그를 플레이어 로그 패널에 표시" ctrl={<Switch label="디버그 로그" on={s.rpg.debugLogs} onChange={(v) => set({ rpg: { debugLogs: v } })} />} />
        <Row icon={<Type size={20} />} title="사용자 지정 폰트" desc="게임 폴더 안의 폰트 파일 경로 (예: fonts/GameFont.ttf)" ctrl={<FontPathInput value={s.rpg.customFont} onSave={(v) => set({ rpg: { customFont: v } })} />} />
        <Row icon={<Monitor size={20} />} title="부드러운 스케일링" desc="픽셀 아트 대신 부드러운 확대 사용" ctrl={<Switch label="부드러운 스케일링" on={s.rpg.smoothScaling} onChange={(v) => set({ rpg: { smoothScaling: v } })} />} />
        <Row icon={<Zap size={20} />} title="VSync" ctrl={<Switch label="VSync" on={s.rpg.vsync} onChange={(v) => set({ rpg: { vsync: v } })} />} />
        <Row icon={<Rabbit size={20} />} title="프레임 스킵" desc="렌더링이 느릴 때 프레임 건너뜀" ctrl={<Switch label="프레임 스킵" on={s.rpg.frameSkip} onChange={(v) => set({ rpg: { frameSkip: v } })} />} />
        <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--outline-variant)" }}>
          <div style={{ fontSize: 15, marginBottom: 6 }}>빨리 감기 속도</div>
          <Slider min={1} max={8} step={1} value={s.rpg.fastForwardSpeed} format={(v) => `x${v}`} onChange={(v) => set({ rpg: { fastForwardSpeed: v } })} />
        </div>
        <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--outline-variant)" }}>
          <div style={{ fontSize: 15, marginBottom: 6 }}>글자 크기</div>
          <Slider min={80} max={200} step={5} value={s.rpg.fontScale} format={(v) => `${v}%`} onChange={(v) => set({ rpg: { fontScale: v } })} />
        </div>
        <Row icon={<Monitor size={20} />} title="창 크기" desc="auto 또는 816x624 형식" ctrl={<FontPathInput value={s.rpg.windowSize} onSave={(v) => set({ rpg: { windowSize: v || "auto" } })} placeholder="auto" />} />
        <Row icon={<Type size={20} />} title="고정 폭 글꼴(Solid Fonts)" desc="비트맵 글꼴 대신 선명한 폰트 사용" ctrl={<Switch label="고정 폭 글꼴" on={s.rpg.solidFonts} onChange={(v) => set({ rpg: { solidFonts: v } })} />} />
        <Row icon={<FileText size={20} />} title="텍스트 클립보드 복사" desc="게임 내 복사 명령을 시스템 클립보드와 연동" ctrl={<Switch label="텍스트 클립보드 복사" on={s.rpg.copyText} onChange={(v) => set({ rpg: { copyText: v } })} />} />
        <Row icon={<Sparkles size={20} />} title="WebGL2 사용" ctrl={<Switch label="WebGL2" on={s.rpg.useWebGL2} onChange={(v) => set({ rpg: { useWebGL2: v } })} />} />
        <Row icon={<Monitor size={20} />} title="큰 비트맵 축소" desc="과도하게 큰 이미지 자동 축소 (메모리 절약)" ctrl={<Switch label="큰 비트맵 축소" on={s.rpg.downscaleLargeBitmaps} onChange={(v) => set({ rpg: { downscaleLargeBitmaps: v } })} />} />
        <Row icon={<Cpu size={20} />} title="PixiJS v5" desc="이전 PixiJS API 호환 모드" ctrl={<Switch label="PixiJS v5" on={s.rpg.usePixi5} onChange={(v) => set({ rpg: { usePixi5: v } })} />} />
        <Row icon={<Zap size={20} />} title="경로 캐시" desc="파일 경로 검색 결과 캐시" ctrl={<Switch label="경로 캐시" on={s.rpg.pathCache} onChange={(v) => set({ rpg: { pathCache: v } })} />} />
        <Row icon={<FileText size={20} />} title="로드 후 스크립트" desc="게임 로드 후 추가 스크립트 실행 허용" ctrl={<Switch label="로드 후 스크립트" on={s.rpg.postloadScripts} onChange={(v) => set({ rpg: { postloadScripts: v } })} />} />
      </Group>

      <Group title="Flash (Ruffle)">
        <Row
          title="렌더러"
          ctrl={
            <Select value={s.ruffle.renderBackend} onChange={(v) => set({ ruffle: { renderBackend: v } })} options={[["opengl", "WebGL"], ["vulkan", "WebGPU"], ["canvas", "Canvas"]]} />
          }
        />
        <Row title="품질" ctrl={<Select value={s.ruffle.quality} onChange={(v) => set({ ruffle: { quality: v } })} options={[["low", "낮음"], ["medium", "보통"], ["high", "높음"], ["best", "최고"]]} />} />
        <Row title="크기 조정" ctrl={<Select value={s.ruffle.scaleMode} onChange={(v) => set({ ruffle: { scaleMode: v } })} options={[["showAll", "전체 표시"], ["exactFit", "꽉 채움"], ["noBorder", "테두리 없음"]]} />} />
        <Row title="레터박스" ctrl={<Select value={s.ruffle.letterbox} onChange={(v) => set({ ruffle: { letterbox: v } })} options={[["visible", "표시"], ["hidden", "숨김"], ["off", "끔"]]} />} />
      </Group>

      <Group title="Ren'Py">
        <Row title="자동 저장" badge={unsupportedBadge} desc="Ren'Py는 Python 엔진이 필요해 웹에서 실행할 수 없습니다. 설정은 저장되며 백업·내보내기에 포함됩니다" ctrl={<Switch label="자동 저장" on={s.renpy.autoSave} onChange={(v) => set({ renpy: { autoSave: v } })} />} />
        <Row title="하드웨어 비디오" ctrl={<Switch label="하드웨어 비디오" on={s.renpy.hwVideo} onChange={(v) => set({ renpy: { hwVideo: v } })} />} />
        <Row title="휴대폰 변형(Phone variant) 사용" ctrl={<Switch label="휴대폰 변형" on={s.renpy.usePhoneVariant} onChange={(v) => set({ renpy: { usePhoneVariant: v } })} />} />
        <Row title="VSync" ctrl={<Switch label="VSync" on={s.renpy.vsync} onChange={(v) => set({ renpy: { vsync: v } })} />} />
        <Row title="메모리 절약 모드" ctrl={<Switch label="메모리 절약" on={s.renpy.lessMemory} onChange={(v) => set({ renpy: { lessMemory: v } })} />} />
        <Row title="업데이트 최소화" ctrl={<Switch label="업데이트 최소화" on={s.renpy.lessUpdates} onChange={(v) => set({ renpy: { lessUpdates: v } })} />} />
        <Row title="모델 기반 렌더링" ctrl={<Switch label="모델 기반 렌더링" on={s.renpy.modelBased} onChange={(v) => set({ renpy: { modelBased: v } })} />} />
        <Row title="RPA 재컴파일" ctrl={<Switch label="재컴파일" on={s.renpy.recompile} onChange={(v) => set({ renpy: { recompile: v } })} />} />
      </Group>

      <Group title="RPG Maker XP / VX / VX Ace / P.Essentials">
        <Row title="Ruby 1.8 사용" badge={unsupportedBadge} desc="첨부 RPGMPlugin의 mkxp/Ruby 계열 호환 설정입니다. Ruby 네이티브 런타임은 웹에서 실행하지 않습니다." ctrl={<Switch label="Ruby 1.8" on={s.rpgOld.useRuby18} onChange={(v) => set({ rpgOld: { useRuby18: v } })} />} />
        <Row title="P.Essentials 수정" ctrl={<Switch label="P.Essentials 수정" on={s.rpgOld.pFixes} onChange={(v) => set({ rpgOld: { pFixes: v } })} />} />
        <Row title="입력 덮어쓰기" desc="플러그인의 jtrigger/jrepeat/jpress 계열 입력 브리지 설정" ctrl={<Switch label="입력 덮어쓰기" on={s.rpgOld.inputOverrides} onChange={(v) => set({ rpgOld: { inputOverrides: v } })} />} />
        <Row title="타일맵 수정" ctrl={<Switch label="타일맵 수정" on={s.rpgOld.tilemapFix} onChange={(v) => set({ rpgOld: { tilemapFix: v } })} />} />
        <Row title="맵 최적화" ctrl={<Switch label="맵 최적화" on={s.rpgOld.mapOptimizer} onChange={(v) => set({ rpgOld: { mapOptimizer: v } })} />} />
        <Row title="오토타일 애니메이션 끄기" ctrl={<Switch label="오토타일 애니메이션 끄기" on={s.rpgOld.disableAutotileAnim} onChange={(v) => set({ rpgOld: { disableAutotileAnim: v } })} />} />
        <Row title="Pokémon 입력 수정" ctrl={<Switch label="Pokémon 입력 수정" on={s.rpgOld.pokemonInputFix} onChange={(v) => set({ rpgOld: { pokemonInputFix: v } })} />} />
        <p className="notice info" style={{ margin: "8px 16px 14px", fontSize: 12.5 }}>
          이 옵션은 플러그인의 호환성 프로필을 보관하기 위한 것입니다. APK의 Android용 .so와 Ruby 런타임은 정적 브라우저 앱에 포함하지 않습니다.
        </p>
      </Group>

      <p style={{ fontSize: 12, color: "var(--on-surface-variant)", padding: "8px 36px 20px" }}>
        지원 엔진: {GAME_TYPES.filter((t) => t.runnable).map((t) => t.label).join(", ")}
      </p>

      {pwOpen && (
        <LockPasswordDialog
          current={global.lockPassword}
          onClose={() => setPwOpen(false)}
          onSave={async (pw) => {
            await updateSettings({ lockPassword: pw }, null);
            setPwOpen(false);
          }}
        />
      )}
      {recording && (
        <MappingRecorder
          code={s.gamepad.mapping[recording]}
          onClose={() => setRecording(null)}
          onChange={async (c) => {
            await set({ gamepad: { mapping: { [recording]: c } } });
            setRecording(null);
          }}
        />
      )}
    </div>
  );
}

function FontPathInput({ value, onSave, placeholder }: { value: string; onSave: (v: string) => void; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <span style={{ display: "flex", gap: 4, alignItems: "center" }}>
      <input
        className="subselect"
        style={{ width: 150 }}
        value={v}
        placeholder={placeholder ?? "없음"}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") onSave(v);
        }}
        onBlur={() => v !== value && onSave(v)}
      />
      {v !== value && (
        <button type="button" className="icon-btn small" aria-label="저장" onClick={() => onSave(v)}>
          <Check size={16} />
        </button>
      )}
    </span>
  );
}

import { mergeSettings } from "../../lib/settings";
function merge(game: { settings?: SettingsPatch }) {
  return mergeSettings(useApp.getState().settings, game.settings);
}
