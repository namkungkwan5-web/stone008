import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  Filter,
  FolderOpen,
  Gamepad2,
  MoreVertical,
  PackageOpen,
  Plus,
  Search,
  SlidersHorizontal,
  X,
  Puzzle,
} from "lucide-react";
import { useApp } from "../../state/store";
import { GAME_TYPES, executionLabel, gameTypeInfo, type Game } from "../../lib/types";
import { formatBytes } from "../../lib/vfs";
import { IconButton, useLongPress } from "../common";

export function AppBar() {
  const { settings, openDialog } = useApp();
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const activeFilters = settings.filter.types.length > 0;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 2);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={"app-bar" + (scrolled ? " scrolled" : "")}>
      {!searchOpen && (
        <div className="title">
          <span className="wordmark">
            <span className="logo">
              <Gamepad2 size={19} strokeWidth={2.2} />
            </span>
            <span>
              <span className="word">JoiPlay</span> <span className="web">Web</span>
            </span>
          </span>
        </div>
      )}
      {searchOpen && (
        <div className="search-field">
          <Search size={18} />
          <input
            autoFocus
            placeholder="게임 이름 검색"
            value={settings.filter.search}
            onChange={(e) => useApp.setState((s) => ({ settings: { ...s.settings, filter: { ...s.settings.filter, search: e.target.value } } }))}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            onClick={() => {
              useApp.setState((s) => ({ settings: { ...s.settings, filter: { ...s.settings.filter, search: "" } } }));
              setSearchOpen(false);
            }}
            aria-label="검색 닫기"
            style={{ display: "grid", placeItems: "center" }}
          >
            <X size={18} />
          </button>
        </div>
      )}
      {!searchOpen && (
        <IconButton label="검색" onClick={() => setSearchOpen(true)}>
          <Search size={20} />
        </IconButton>
      )}
      <IconButton label="정렬/필터" active={activeFilters} onClick={() => openDialog({ kind: "sortFilter" })}>
        <Filter size={20} />
      </IconButton>
      <IconButton label="메뉴 더 보기" onClick={() => openDialog({ kind: "appMenu" })}>
        <MoreVertical size={22} />
      </IconButton>
    </header>
  );
}

export function TypeChips() {
  const { settings } = useApp();
  const types = settings.filter.types;
  if (!types.length && !settings.filter.search) return null;
  return (
    <div className="chips">
      {settings.filter.search && (
        <span className="chip selected">
          "{settings.filter.search}" 검색 중
        </span>
      )}
      {types.map((t) => (
        <button
          type="button"
          key={t}
          className="chip selected ripple-host"
          onClick={() =>
            useApp.setState((s) => ({ settings: { ...s.settings, filter: { ...s.settings.filter, types: s.settings.filter.types.filter((x) => x !== t) } } }))
          }
        >
          {gameTypeInfo(t).label}
          <span className="x">
            <X size={13} />
          </span>
        </button>
      ))}
    </div>
  );
}

export function filteredGames(games: Game[], filter: { search: string; types: Game["type"][]; sort: string }) {
  const q = filter.search.trim().toLowerCase();
  let list = games.filter((g) => (!q || g.name.toLowerCase().includes(q)) && (!filter.types.length || filter.types.includes(g.type)));
  const sort = filter.sort;
  list = [...list].sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name, "ko");
    if (sort === "date") return (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt);
    if (sort === "popularity") return (b.playCount || 0) - (a.playCount || 0) || b.addedAt - a.addedAt;
    return a.addedAt - b.addedAt;
  });
  return list;
}

export const GameCard = memo(function GameCard({ game }: { game: Game }) {
  const launch = useApp((s) => s.launch);
  const openDialog = useApp((s) => s.openDialog);
  const info = gameTypeInfo(game.type);
  const lp = useLongPress((p) => openDialogAt(p, game.id));
  return (
    <div
      className="game-card ripple-host"
      role="button"
      tabIndex={0}
      onPointerDown={lp.onPointerDown}
      onPointerMove={lp.onPointerMove}
      onPointerUp={lp.onPointerUp}
      onPointerLeave={lp.onPointerLeave}
      onContextMenu={lp.onContextMenu}
      onClick={() => {
        if (!lp.wasLongPress()) launch(game);
      }}
      onKeyDown={(e) => e.key === "Enter" && launch(game)}
    >
      <div className="tile">
        <img src={game.icon} alt="" draggable={false} loading="lazy" decoding="async" />
        <span className="type-badge">{info.short}</span>
        {game.demo && <span className="demo-tag">샘플</span>}
      </div>
      <div className="name">{game.name}</div>
      <div className="ver">
        {game.version ? `v${game.version}` : info.label}
        <span style={{ marginLeft: 6, color: info.execution === "native" ? "var(--error)" : "var(--primary)" }}>{executionLabel(info.execution)}</span>
      </div>
      <button
        type="button"
        className="more"
        aria-label="게임 메뉴"
        onClick={(e) => {
          e.stopPropagation();
          openDialog({ kind: "gameMenu", gameId: game.id });
        }}
      >
        <MoreVertical size={16} />
      </button>
    </div>
  );
});

function openDialogAt(_p: { clientX: number; clientY: number }, gameId: string) {
  useApp.getState().openDialog({ kind: "gameMenu", gameId });
}

export const GameListItem = memo(function GameListItem({ game }: { game: Game }) {
  const launch = useApp((s) => s.launch);
  const openDialog = useApp((s) => s.openDialog);
  const info = gameTypeInfo(game.type);
  const lp = useLongPress(() => openDialog({ kind: "gameMenu", gameId: game.id }));
  return (
    <div
      className="list-item ripple-host"
      role="button"
      tabIndex={0}
      onPointerDown={lp.onPointerDown}
      onPointerMove={lp.onPointerMove}
      onPointerUp={lp.onPointerUp}
      onPointerLeave={lp.onPointerLeave}
      onContextMenu={lp.onContextMenu}
      onClick={() => !lp.wasLongPress() && launch(game)}
      onKeyDown={(e) => e.key === "Enter" && launch(game)}
    >
      <div className="tile">
        <img src={game.icon} alt="" draggable={false} loading="lazy" decoding="async" />
      </div>
      <div className="meta">
        <div className="name">
          {game.name} {game.demo && <span className="badge ok" style={{ marginLeft: 6 }}>샘플</span>}
        </div>
        <div className="desc">
          {info.label} · {executionLabel(info.execution)}
          {game.version ? ` · v${game.version}` : ""} · {formatBytes(game.totalSize)} · {game.fileCount.toLocaleString()}개 파일
        </div>
      </div>
      <IconButton label="게임 메뉴" onClick={() => openDialog({ kind: "gameMenu", gameId: game.id })}>
        <MoreVertical size={20} />
      </IconButton>
    </div>
  );
});

export function GameLibrary() {
  const { games, settings } = useApp();
  const list = useMemo(() => filteredGames(games, settings.filter), [games, settings.filter]);
  if (!games.length) return <EmptyLibrary />;
  return (
    <section>
      <div className="section-label">
        <Puzzle size={15} />
        게임 <span className="count">{list.length !== games.length ? `${list.length} / ${games.length}` : games.length}</span>
      </div>
      {!list.length ? (
        <div className="empty" style={{ paddingTop: 40 }}>
          <p>조건에 맞는 게임이 없습니다.</p>
          <button
            type="button"
            className="text-btn outline"
            onClick={() => useApp.setState((s) => ({ settings: { ...s.settings, filter: { ...s.settings.filter, search: "", types: [] } } }))}
          >
            필터 지우기
          </button>
        </div>
      ) : settings.layout === "list" ? (
        <div className="game-list">
          {list.map((g) => (
            <GameListItem key={g.id} game={g} />
          ))}
        </div>
      ) : (
        <div className={"game-grid " + (settings.layout === "grid_large" ? "large" : "small")}>
          {list.map((g) => (
            <GameCard key={g.id} game={g} />
          ))}
        </div>
      )}
    </section>
  );
}

function EmptyLibrary() {
  const openDialog = useApp((s) => s.openDialog);
  return (
    <div className="empty">
      <div className="art">
        <Gamepad2 size={56} strokeWidth={1.4} />
      </div>
      <h2>아직 등록된 게임이 없습니다</h2>
      <p>RPG Maker MZ/MV/XP/VX/VX Ace, HTML, TyranoBuilder, Construct 게임을 폴더나 압축 파일로 가져오세요. 엔진에 맞는 웹 또는 WASM 실행 경로를 자동으로 선택합니다.</p>
      <div className="actions">
        <button type="button" className="text-btn filled ripple-host" onClick={() => openDialog({ kind: "addGame" })}>
          <Plus size={18} /> 게임 추가
        </button>
        <button type="button" className="text-btn outline ripple-host" onClick={() => openDialog({ kind: "importArchive" })}>
          <Archive size={18} /> 압축 파일 가져오기
        </button>
      </div>
    </div>
  );
}

export function LauncherFab() {
  const { openDialog } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [open]);
  const pick = (kind: "addGame" | "importArchive" | "installPackage") => {
    setOpen(false);
    openDialog({ kind });
  };
  return (
    <div className="fab-wrap" ref={ref}>
      {open && (
        <>
          <button type="button" className="fab-mini ripple-host" style={{ animationDelay: "40ms" }} onClick={() => pick("installPackage")}>
            <span className="ic">
              <PackageOpen size={18} />
            </span>
            패키지 설치 (.jgp)
          </button>
          <button type="button" className="fab-mini ripple-host" style={{ animationDelay: "20ms" }} onClick={() => pick("importArchive")}>
            <span className="ic">
              <Archive size={18} />
            </span>
            압축 파일 가져오기
          </button>
          <button type="button" className="fab-mini ripple-host" onClick={() => pick("addGame")}>
            <span className="ic">
              <FolderOpen size={18} />
            </span>
            게임 추가
          </button>
        </>
      )}
      <button type="button" className={"fab ripple-host" + (open ? " open" : "")} aria-label="게임 추가" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Plus size={26} />
      </button>
    </div>
  );
}

export function SortFilterSheet() {
  const { settings, closeDialog, setSettings } = useApp();
  const f = settings.filter;
  const [search, setSearch] = useState(f.search);
  const [types, setTypes] = useState<Game["type"][]>(f.types);
  const [sort, setSort] = useState(f.sort);
  const [asDefault, setAsDefault] = useState(false);
  const usedTypes = GAME_TYPES;
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && closeDialog()}>
      <div className="dialog ripple-host" role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div className="ico">
            <SlidersHorizontal size={20} />
          </div>
          <h2>정렬 및 필터</h2>
          <IconButton label="닫기" onClick={closeDialog}>
            <X size={20} />
          </IconButton>
        </div>
        <div className="dialog-body">
          <label className="field">
            <span>검색</span>
            <input type="text" value={search} placeholder="게임 이름" onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          </label>
          <div className="field">
            <span>타입</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button type="button" className={"chip ripple-host" + (types.length === 0 ? " selected" : "")} onClick={() => setTypes([])}>
                전체
              </button>
              {usedTypes.map((t) => (
                <button
                  type="button"
                  key={t.id}
                  className={"chip ripple-host" + (types.includes(t.id) ? " selected" : "")}
                  onClick={() => setTypes(types.includes(t.id) ? types.filter((x) => x !== t.id) : [...types, t.id])}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>정렬</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="none">정렬 안 함</option>
              <option value="name">이름</option>
              <option value="date">최근 플레이</option>
              <option value="popularity">인기도</option>
            </select>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8, cursor: "pointer" }}>
            <span className={"check" + (asDefault ? " on" : "")} onClick={() => setAsDefault(!asDefault)}>
              {asDefault && (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4">
                  <path d="M5 12l5 5L20 7" />
                </svg>
              )}
            </span>
            <span style={{ fontSize: 14 }}>선택한 정렬을 기본값으로 사용</span>
          </label>
        </div>
        <div className="dialog-actions">
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              setSearch("");
              setTypes([]);
              setSort("none");
            }}
          >
            지우기
          </button>
          <button
            type="button"
            className="text-btn filled"
            onClick={async () => {
              await setSettings({ ...settings, filter: { search, types, sort } });
              closeDialog();
            }}
          >
            필터
          </button>
        </div>
      </div>
    </div>
  );
}
