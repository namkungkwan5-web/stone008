import { useEffect, useMemo, useRef, useState } from "react";
import { Coins, Heart, Package, RefreshCw, Save, ScrollText, Sparkles, Terminal, Trash2, ToggleLeft, Variable, X } from "lucide-react";
import { IconButton } from "../common";
import type { LogEntry } from "./types";

export type Ev = (code: string) => Promise<unknown>;

function fmt(v: unknown): string {
  if (v === undefined) return "undefined";
  if (v === null) return "null";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="cheat-section">
      <h4 style={{ display: "flex", alignItems: "center", gap: 6 }}>
        {icon} {title}
      </h4>
      {children}
    </div>
  );
}

function NumField({ label, onApply, buttonLabel }: { label: string; onApply: (n: number) => void; buttonLabel: string }) {
  const [v, setV] = useState("");
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(v);
        if (Number.isFinite(n)) onApply(n);
        setV("");
      }}
    >
      <label className="field">
        <span>{label}</span>
        <input type="number" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      </label>
      <button type="submit" className="text-btn tonal" disabled={!v}>
        {buttonLabel}
      </button>
    </form>
  );
}

export function CheatPanel({ ev, enabled, rpg = true }: { ev: Ev; enabled: boolean; rpg?: boolean }) {
  const [gold, setGold] = useState<number | null>(null);
  const [hp, setHp] = useState<{ name: string; hp: number; mhp: number; mp: number; mmp: number }[]>([]);
  const [items, setItems] = useState<{ id: number; name: string; n: number }[]>([]);
  const [vars, setVars] = useState<{ id: number; name: string; v: string }[]>([]);
  const [sws, setSws] = useState<{ id: number; name: string; on: boolean }[]>([]);
  const [msg, setMsg] = useState("");
  const [code, setCode] = useState("");
  const [codeOut, setCodeOut] = useState("");
  const [tab, setTab] = useState<"main" | "var" | "sw" | "items" | "code">(rpg ? "main" : "code");
  const [filter, setFilter] = useState("");

  const refresh = async () => {
    if (!enabled || !rpg) return;
    try {
      const r = (await ev(
        "JSON.stringify({gold:$gameParty.gold(),hp:$gameParty.members().map(function(a){return {name:a.name(),hp:a.hp,mp:a.mp,mhp:a.mhp,mmp:a.mmp}}),items:$dataItems.map(function(it,i){return it?{id:i,name:it.name,n:$gameParty.numItems(it)}:null}).filter(Boolean),vars:$dataSystem.variables.map(function(n,i){return {id:i,name:n,v:String($gameVariables.value(i))}}),sws:$dataSystem.switches.map(function(n,i){return {id:i,name:n,on:$gameSwitches.value(i)}})})",
      )) as string;
      const d = JSON.parse(r);
      setGold(d.gold);
      setHp(d.hp ?? []);
      setItems(d.items ?? []);
      setVars(d.vars ?? []);
      setSws(d.sws ?? []);
    } catch (e) {
      setMsg("치트 정보를 읽을 수 없습니다: " + String((e as Error).message || e));
    }
  };

  useEffect(() => {
    if (rpg) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, rpg]);

  const run = async (c: string, label: string) => {
    try {
      await ev(c);
      setMsg(label);
      refresh();
    } catch (e) {
      setMsg(String((e as Error).message || e));
    }
  };

  const f = filter.trim().toLowerCase();
  const fVars = useMemo(() => (f ? vars.filter((v) => v.name.toLowerCase().includes(f) || String(v.id) === f) : vars), [vars, f]);
  const fSws = useMemo(() => (f ? sws.filter((v) => v.name.toLowerCase().includes(f) || String(v.id) === f) : sws), [sws, f]);

  if (!enabled) {
    return (
      <div className="panel-body">
        <p className="notice info">
          <span className="n-ic">
            <Sparkles size={18} />
          </span>
          <span>치트는 설정에서 "치트 사용"을 켜야 나타납니다.</span>
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="tabs">
        {(
          (rpg
            ? [
                ["main", "일반"],
                ["var", `변수 ${vars.length}`],
                ["sw", `스위치 ${sws.length}`],
                ["items", "아이템"],
                ["code", "코드"],
              ]
            : [["code", "JavaScript 실행"]]) as [typeof tab, string][]
        ).map(([id, l]) => (
          <button key={id} type="button" className={"tab ripple-host" + (tab === id ? " on" : "")} onClick={() => setTab(id)}>
            {l}
          </button>
        ))}
      </div>
      <div className="panel-body">
        {(tab === "var" || tab === "sw" || tab === "items") && (
          <input
            className="subselect"
            style={{ width: "100%", margin: "8px 0" }}
            placeholder="이름 또는 ID로 검색"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        )}
        {msg && <p style={{ fontSize: 12.5, color: "var(--primary)", margin: "6px 0" }}>{msg}</p>}

        {tab === "main" && (
          <>
            <Section title={`골드 ${gold ?? "?"}`} icon={<Coins size={15} />}>
              <div className="cheat-grid">
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("$gameParty.gainGold(10000)", "+10,000")}>
                  +10,000
                </button>
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("$gameParty.gainGold(999999)", "+999,999")}>
                  +999,999
                </button>
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("$gameParty.loseGold(Math.min($gameParty.gold(),999999))", "골드 초기화")}>
                  0으로
                </button>
              </div>
              <NumField label="골드 설정" buttonLabel="설정" onApply={(n) => run(`$gameParty.loseGold($gameParty.gold());$gameParty.gainGold(${Math.max(0, Math.floor(n))})`, `골드를 ${n}로 설정`)} />
            </Section>
            <Section title="아군" icon={<Heart size={15} />}>
              <div style={{ fontSize: 13, margin: "4px 0 8px" }}>
                {hp.map((a) => (
                  <div key={a.name} style={{ display: "flex", gap: 8 }}>
                    <b style={{ width: 80, overflow: "hidden", textOverflow: "ellipsis" }}>{a.name}</b>
                    <span>
                      HP {a.hp}/{a.mhp} · MP {a.mp}/{a.mmp}
                    </span>
                  </div>
                ))}
                {!hp.length && <span style={{ opacity: 0.7 }}>아군 없음</span>}
              </div>
              <div className="cheat-grid">
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("$gameParty.members().forEach(function(a){a.recoverAll()})", "전원 회복")}>
                  <Heart size={15} /> 전원 회복
                </button>
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("$gameParty.members().forEach(function(a){a.gainHp(a.mhp-a.hp);a.gainMp(a.mmp-a.mp)})", "HP/MP 최대")}>
                  HP/MP 최대
                </button>
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("$gameParty.members().forEach(function(a){a.gainExp(a.finalExp?0:9999)})", "경험치 +9999")}>
                  경험치 +9999
                </button>
              </div>
            </Section>
            <Section title="기타" icon={<Sparkles size={15} />}>
              <div className="cheat-grid">
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("if($gameSystem&&$gameSystem.disableEncounter)$gameSystem.disableEncounter();", "조우 끄기")}>
                  <ToggleLeft size={15} /> 조우 끄기
                </button>
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("if($gameSystem&&$gameSystem.enableEncounter)$gameSystem.enableEncounter();", "조우 켜기")}>
                  <ToggleLeft size={15} /> 조우 켜기
                </button>
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("DataManager.saveGame(1)", "슬롯 1에 저장")}>
                  <Save size={15} /> 슬롯 1에 저장
                </button>
              </div>
            </Section>
          </>
        )}

        {tab === "var" && (
          <div>
            {fVars.slice(0, 400).map((v) => (
              <VariableRow key={v.id} id={v.id} name={v.name} value={v.v} onSet={(nv) => run(`$gameVariables.setValue(${v.id},${JSON.stringify(nv)});$gameVariables.onChange&&$gameVariables.onChange();$gameMap.requestRefresh&&$gameMap.requestRefresh()`, `변수 ${v.id} 설정`)} />
            ))}
            {!vars.length && <p style={{ opacity: 0.7 }}>변수를 불러오지 못했습니다 (MV/MZ 게임에서만 지원).</p>}
          </div>
        )}

        {tab === "sw" && (
          <div>
            {fSws.slice(0, 400).map((s) => (
              <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--outline-variant)" }}>
                <span style={{ width: 34, opacity: 0.6, fontFamily: "monospace" }}>{s.id}</span>
                <span style={{ flex: 1, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</span>
                <button
                  type="button"
                  className={"chip ripple-host" + (s.on ? " selected" : "")}
                  onClick={() => run(`$gameSwitches.setValue(${s.id},${!s.on});$gameSwitches.onChange&&$gameSwitches.onChange()`, `스위치 ${s.id} ${!s.on ? "ON" : "OFF"}`)}
                >
                  {s.on ? "ON" : "OFF"}
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === "items" && (
          <>
            <Section title="모든 아이템" icon={<Package size={15} />}>
              <div className="cheat-grid">
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("$dataItems.forEach(function(it){if(it)$gameParty.gainItem(it,1)})", "모든 아이템 +1")}>
                  모든 아이템 +1
                </button>
                <button type="button" className="cheat-btn ripple-host" onClick={() => run("$dataItems.forEach(function(it){if(it)$gameParty.gainItem(it,99)})", "모든 아이템 +99")}>
                  모든 아이템 +99
                </button>
              </div>
              <NumField label="아이템 ID" buttonLabel="+99" onApply={(n) => run(`$gameParty.gainItem($dataItems[${Math.floor(n)}],99)`, `아이템 ${n} +99`)} />
            </Section>
            <div style={{ marginTop: 12 }}>
              {items.map((it) => (
                <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--outline-variant)" }}>
                  <span style={{ width: 34, opacity: 0.6, fontFamily: "monospace" }}>{it.id}</span>
                  <span style={{ flex: 1, fontSize: 13.5 }}>{it.name}</span>
                  <span style={{ fontFamily: "monospace" }}>x{it.n}</span>
                  <button type="button" className="text-btn" style={{ height: 30, padding: "0 8px" }} onClick={() => run(`$gameParty.gainItem($dataItems[${it.id}],10)`, `${it.name} +10`)}>
                    +10
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "code" && (
          <>
            <p style={{ fontSize: 12.5, color: "var(--on-surface-variant)" }}>게임 컨텍스트에서 JavaScript를 실행합니다. $gameParty, $gameVariables 등 전역 객체를 사용할 수 있습니다.</p>
            <textarea
              rows={6}
              value={code}
              placeholder="예: $gameParty.gainGold(100)"
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              style={{ width: "100%", borderRadius: 12, padding: 10, background: "var(--surface-container)", color: "var(--on-surface)", border: "1px solid var(--outline)", fontFamily: "monospace", fontSize: 13, boxSizing: "border-box" }}
            />
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="text-btn filled"
                onClick={async () => {
                  try {
                    setCodeOut(fmt(await ev(code)));
                  } catch (e) {
                    setCodeOut("오류: " + String((e as Error).message || e));
                  }
                }}
              >
                실행
              </button>
              <button
                type="button"
                className="text-btn"
                onClick={async () => {
                  try {
                    setCodeOut(fmt(await ev("$dataMap && $dataMap.infos ? 'map ' + $gameMap.mapId() : typeof $gamePlayer")));
                  } catch (e) {
                    setCodeOut("오류: " + String((e as Error).message || e));
                  }
                }}
              >
                현재 상태
              </button>
            </div>
            {codeOut && <pre style={{ fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-all", background: "var(--surface-container)", padding: 10, borderRadius: 10, maxHeight: 240, overflow: "auto" }}>{codeOut}</pre>}
          </>
        )}
        <button type="button" className="text-btn" style={{ marginTop: 14 }} onClick={refresh}>
          <RefreshCw size={15} /> 새로고침
        </button>
      </div>
    </>
  );
}

function VariableRow({ id, name, value, onSet }: { id: number; name: string; value: string; onSet: (v: string | number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const num = Number(v);
  const val: string | number = v.trim() !== "" && Number.isFinite(num) ? num : v;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: "1px solid var(--outline-variant)" }}>
      <Variable size={14} style={{ opacity: 0.6, flex: "none" }} />
      <span style={{ width: 30, opacity: 0.6, fontFamily: "monospace", flex: "none" }}>{id}</span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={name}>
        {name || "(이름 없음)"}
      </span>
      <input
        className="subselect"
        style={{ width: 96, height: 32 }}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") onSet(val);
        }}
        onBlur={() => v !== value && onSet(val)}
      />
    </div>
  );
}

export function LogsPanel({ logs, onClear, onClose }: { logs: LogEntry[]; onClear: () => void; onClose: () => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs]);
  return (
    <div className="panel-body">
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <button type="button" className="text-btn" onClick={onClear}>
          <Trash2 size={15} /> 지우기
        </button>
        <button
          type="button"
          className="text-btn"
          onClick={() => {
            navigator.clipboard?.writeText(logs.map((l) => `[${l.level}] ${l.text}`).join("\n")).catch(() => {});
            onClose();
          }}
        >
          <ScrollText size={15} /> 복사
        </button>
      </div>
      {!logs.length && (
        <p style={{ opacity: 0.6, fontSize: 13 }}>
          <Terminal size={15} /> 로그가 없습니다. 설정에서 "디버그 로그"를 켜면 게임 콘솔 출력이 표시됩니다.
        </p>
      )}
      <div className="log-list" ref={listRef} style={{ maxHeight: "100%" }}>
        {logs.map((l, i) => (
          <div key={i} className={"log-item" + (l.level === "error" ? " error" : l.level === "warn" ? " warn" : "")}>
            [{l.level}] {l.text}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PanelHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="panel-head">
      <h3>{title}</h3>
      <IconButton label="닫기" onClick={onClose}>
        <X size={20} />
      </IconButton>
    </div>
  );
}
