import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  Users,
  Copy,
  Heart,
  Flame,
  Flower2,
  Cloud,
  Star,
  ArrowLeft,
} from "lucide-react";
import "./style.css";
import { supabase } from "./supabase";

const statusOptions = [
  { key: "study", label: "공부 중", emoji: "📚", weather: "clear" },
  { key: "rest", label: "쉬는 중", emoji: "🌴", weather: "sun" },
  { key: "busy", label: "바쁨", emoji: "☁️", weather: "cloud" },
  { key: "play", label: "놀고 싶음", emoji: "🎮", weather: "spark" },
  { key: "sleep", label: "잠수 중", emoji: "🌙", weather: "night" },
];

const reactionOptions = [
  { key: "heart", label: "하트", icon: Heart },
  { key: "flower", label: "꽃", icon: Flower2 },
  { key: "fire", label: "불꽃", icon: Flame },
  { key: "cloud", label: "구름", icon: Cloud },
  { key: "star", label: "별", icon: Star },
];

function makeCode() {
  return crypto.randomUUID().slice(0, 8).toUpperCase();
}

function getIslandPosition(index, total) {
  if (total <= 1) {
    return { x: 50, y: 48 };
  }

  const centerX = 50;
  const centerY = 52;
  const radius = total <= 4 ? 26 : total <= 8 ? 32 : 36;
  const angle = (index / total) * Math.PI * 2 - Math.PI / 2;

  return {
    x: centerX + radius * Math.cos(angle),
    y: centerY + radius * Math.sin(angle),
  };
}

async function withTimeout(promise, ms = 7000) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("요청 시간이 초과됐어요.")), ms)
    ),
  ]);
}

function App() {
  const [authUser, setAuthUser] = useState(null);
  const [user, setUser] = useState(null);
  const [worlds, setWorlds] = useState([]);
  const [screen, setScreen] = useState("login");
  const [selectedWorldId, setSelectedWorldId] = useState(null);
  const [selectedIsland, setSelectedIsland] = useState(null);
  const [loading, setLoading] = useState(true);

  const selectedWorld = useMemo(
    () => worlds.find((world) => world.id === selectedWorldId),
    [worlds, selectedWorldId]
  );

  useEffect(() => {
    checkLogin();
  }, []);

  async function checkLogin() {
    try {
      const { data, error } = await withTimeout(supabase.auth.getSession());
      if (error) throw error;

      if (!data.session?.user) {
        setScreen("login");
        return;
      }

      const currentAuthUser = data.session.user;
      setAuthUser(currentAuthUser);

      const { data: profile } = await withTimeout(
        supabase
          .from("profiles")
          .select("id, email, nickname")
          .eq("id", currentAuthUser.id)
          .maybeSingle()
      );

      if (profile?.nickname) {
        const nextUser = {
          id: currentAuthUser.id,
          email: currentAuthUser.email,
          nickname: profile.nickname,
          avatar: "🌱",
        };

        setUser(nextUser);
        await loadMyWorlds(nextUser.id);
        setScreen("worldList");
      } else {
        setScreen("setNickname");
      }
    } catch (error) {
      console.log("로그인 확인 오류:", error);
      setScreen("login");
    } finally {
      setLoading(false);
    }
  }

  async function loadMyWorlds(userId) {
    const { data: memberRows, error: memberError } = await withTimeout(
      supabase.from("world_members").select("world_id").eq("user_id", userId)
    );

    if (memberError) throw memberError;

    const worldIds = [...new Set((memberRows || []).map((row) => row.world_id))];

    if (worldIds.length === 0) {
      setWorlds([]);
      setSelectedWorldId(null);
      return [];
    }

    const { data: worldRows, error: worldError } = await withTimeout(
      supabase.from("worlds").select("*").in("id", worldIds)
    );

    if (worldError) throw worldError;

    const { data: islandRows, error: islandError } = await withTimeout(
      supabase.from("islands").select("*").in("world_id", worldIds)
    );

    if (islandError) throw islandError;

    const islandIds = (islandRows || []).map((island) => island.id);
    let reactionRows = [];

    if (islandIds.length > 0) {
      const { data, error } = await withTimeout(
        supabase.from("island_reactions").select("*").in("island_id", islandIds)
      );

      if (!error) reactionRows = data || [];
    }

    const reactionMap = {};

    reactionRows.forEach((reaction) => {
      if (!reactionMap[reaction.island_id]) {
        reactionMap[reaction.island_id] = {};
      }

      reactionMap[reaction.island_id][reaction.reaction] =
        (reactionMap[reaction.island_id][reaction.reaction] || 0) + 1;
    });

    const nextWorlds = (worldRows || []).map((world) => {
      const worldIslands = (islandRows || []).filter(
        (island) => island.world_id === world.id
      );

      return {
        id: world.id,
        name: world.name,
        theme: world.theme || "바다",
        inviteCode: world.invite_code,
        islands: worldIslands.map((island, index, arr) => {
          const position = getIslandPosition(index, arr.length);

          return {
            id: island.id,
            userId: island.user_id,
            owner: island.island_name?.replace("의 섬", "") || "친구",
            name: island.island_name,
            status: island.status,
            message: island.message,
            x: position.x,
            y: position.y,
            reactions: reactionMap[island.id] || {},
          };
        }),
      };
    });

    setWorlds(nextWorlds);
    return nextWorlds;
  }

  async function login(email) {
    try {
      const { error } = await withTimeout(
        supabase.auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: window.location.origin,
          },
        })
      );

      if (error) throw error;
      alert("이메일로 로그인 링크를 보냈어요.");
    } catch (error) {
      alert("로그인 실패: " + error.message);
    }
  }

  async function saveNickname(nickname) {
    if (!authUser?.id) {
      alert("로그인 정보가 없어요. 다시 로그인해 주세요.");
      setScreen("login");
      return;
    }

    try {
      const { error } = await withTimeout(
        supabase.from("profiles").upsert({
          id: authUser.id,
          email: authUser.email,
          nickname,
        })
      );

      if (error) throw error;

      const nextUser = {
        id: authUser.id,
        email: authUser.email,
        nickname,
        avatar: "🌱",
      };

      setUser(nextUser);
      await loadMyWorlds(nextUser.id);
      setScreen("worldList");
    } catch (error) {
      alert("닉네임 저장 실패: " + error.message);
    }
  }

  async function logout() {
    try {
      await withTimeout(supabase.auth.signOut());
    } catch (error) {
      console.log("로그아웃 오류:", error);
    }

    setAuthUser(null);
    setUser(null);
    setWorlds([]);
    setSelectedWorldId(null);
    setSelectedIsland(null);
    setScreen("login");
  }

  async function createWorld(name, theme) {
    if (!user?.id) {
      alert("로그인이 필요해요.");
      return;
    }

    const inviteCode = makeCode();

    try {
      const { data: savedWorld, error: worldError } = await withTimeout(
        supabase
          .from("worlds")
          .insert({
            name,
            theme,
            invite_code: inviteCode,
            owner_id: user.id,
          })
          .select()
          .single()
      );

      if (worldError) throw worldError;

      const { error: memberError } = await withTimeout(
        supabase.from("world_members").upsert(
          {
            world_id: savedWorld.id,
            user_id: user.id,
          },
          {
            onConflict: "world_id,user_id",
          }
        )
      );

      if (memberError) throw memberError;

      const { error: islandError } = await withTimeout(
        supabase.from("islands").insert({
          world_id: savedWorld.id,
          user_id: user.id,
          island_name: `${user.nickname}의 섬`,
          status: "rest",
          message: "방금 섬에 도착했어요!",
          position_x: 50,
          position_y: 48,
        })
      );

      if (islandError) throw islandError;

      await loadMyWorlds(user.id);
      setSelectedWorldId(savedWorld.id);
      setScreen("map");

      alert("지도와 내 섬이 저장됐어요.");
    } catch (error) {
      alert("지도 만들기 실패: " + error.message);
    }
  }

  async function joinWorld(code) {
    if (!user?.id) {
      alert("로그인이 필요해요.");
      return;
    }

    const inviteCode = code.trim().toUpperCase();

    try {
      const { data: world, error: worldError } = await withTimeout(
        supabase
          .from("worlds")
          .select("*")
          .eq("invite_code", inviteCode)
          .maybeSingle()
      );

      if (worldError) throw worldError;

      if (!world) {
        alert("초대코드를 찾을 수 없어요.");
        return;
      }

      const { error: memberError } = await withTimeout(
        supabase.from("world_members").upsert(
          {
            world_id: world.id,
            user_id: user.id,
          },
          {
            onConflict: "world_id,user_id",
          }
        )
      );

      if (memberError) throw memberError;

      const { data: existingIsland, error: existingError } = await withTimeout(
        supabase
          .from("islands")
          .select("id")
          .eq("world_id", world.id)
          .eq("user_id", user.id)
          .maybeSingle()
      );

      if (existingError) throw existingError;

      if (!existingIsland) {
        const { error: islandError } = await withTimeout(
          supabase.from("islands").insert({
            world_id: world.id,
            user_id: user.id,
            island_name: `${user.nickname}의 섬`,
            status: "rest",
            message: "방금 섬에 도착했어요!",
            position_x: 50,
            position_y: 48,
          })
        );

        if (islandError) throw islandError;
      }

      await loadMyWorlds(user.id);
      setSelectedWorldId(world.id);
      setScreen("map");

      alert("지도에 참여했어요.");
    } catch (error) {
      alert("지도 참여 실패: " + error.message);
    }
  }

  async function saveIsland(updatedIsland) {
    try {
      const { error } = await withTimeout(
        supabase
          .from("islands")
          .update({
            island_name: updatedIsland.name,
            status: updatedIsland.status,
            message: updatedIsland.message,
            updated_at: new Date().toISOString(),
          })
          .eq("id", updatedIsland.id)
      );

      if (error) throw error;

      await loadMyWorlds(user.id);
      setScreen("map");
    } catch (error) {
      alert("섬 저장 실패: " + error.message);
    }
  }

  async function addReaction(islandId, reactionKey) {
    try {
      const { error } = await withTimeout(
        supabase.from("island_reactions").insert({
          island_id: islandId,
          user_id: user.id,
          reaction: reactionKey,
        })
      );

      if (error) throw error;

      const nextWorlds = await loadMyWorlds(user.id);

      const updatedIsland = nextWorlds
        .flatMap((world) => world.islands)
        .find((island) => island.id === islandId);

      setSelectedIsland(updatedIsland || null);
    } catch (error) {
      alert("반응 저장 실패: " + error.message);
    }
  }

  if (loading) return <div className="app">로딩 중...</div>;

  return (
    <div className="app">
      {screen === "login" && <LoginScreen onLogin={login} />}

      {screen === "setNickname" && (
        <NicknameScreen
          email={authUser?.email}
          onSave={saveNickname}
          onLogout={logout}
        />
      )}

      {screen === "worldList" && (
        <WorldList
          user={user}
          worlds={worlds}
          onOpen={(id) => {
            setSelectedWorldId(id);
            setScreen("map");
          }}
          onCreate={() => setScreen("createWorld")}
          onJoin={() => setScreen("joinWorld")}
          onLogout={logout}
        />
      )}

      {screen === "createWorld" && (
        <CreateWorld
          onBack={() => setScreen("worldList")}
          onCreate={createWorld}
        />
      )}

      {screen === "joinWorld" && (
        <JoinWorld onBack={() => setScreen("worldList")} onJoin={joinWorld} />
      )}

      {screen === "map" && selectedWorld && (
        <IslandMap
          world={selectedWorld}
          onBack={() => setScreen("worldList")}
          onEditMine={() => setScreen("editIsland")}
          onSelectIsland={setSelectedIsland}
          onCopyCode={() => {
            navigator.clipboard?.writeText(selectedWorld.inviteCode);
            alert(`초대코드 ${selectedWorld.inviteCode}를 복사했어요!`);
          }}
        />
      )}

      {screen === "editIsland" && selectedWorld && (
        <EditIsland
          world={selectedWorld}
          user={user}
          onBack={() => setScreen("map")}
          onSave={saveIsland}
        />
      )}

      {selectedIsland && (
        <IslandDetail
          island={selectedIsland}
          onClose={() => setSelectedIsland(null)}
          onReact={(reactionKey) => addReaction(selectedIsland.id, reactionKey)}
        />
      )}
    </div>
  );
}

function LoginScreen({ onLogin }) {
  const [email, setEmail] = useState("");

  function handleLogin() {
    if (!email.trim()) {
      alert("이메일을 입력해 주세요.");
      return;
    }

    onLogin(email.trim());
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <h1>Islandly</h1>
        <p>친구들과 나만의 섬 지도를 만들어보세요</p>

        <input
          type="email"
          placeholder="이메일"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <button type="button" onClick={handleLogin}>
          이메일로 시작하기
        </button>
      </div>
    </div>
  );
}

function NicknameScreen({ email, onSave, onLogout }) {
  const [nickname, setNickname] = useState("");

  function handleSave() {
    if (!nickname.trim()) {
      alert("닉네임을 입력해 주세요.");
      return;
    }

    onSave(nickname.trim());
  }

  return (
    <main className="phone card-soft">
      <header className="topbar">
        <h1>닉네임 설정</h1>
        <span />
      </header>

      <p style={{ fontSize: 13, opacity: 0.7 }}>{email}</p>

      <label>앱에서 사용할 닉네임</label>
      <input
        type="text"
        placeholder="예: 유성원"
        value={nickname}
        onChange={(e) => setNickname(e.target.value)}
      />

      <button type="button" onClick={handleSave}>
        저장하고 시작하기
      </button>

      <button type="button" className="outline" onClick={onLogout}>
        로그아웃
      </button>
    </main>
  );
}

function WorldList({ user, worlds, onOpen, onCreate, onJoin, onLogout }) {
  return (
    <main className="phone card-soft">
      <header className="topbar">
        <h1>내 지도</h1>
        <div className="avatar">{user?.avatar}</div>
      </header>

      <p style={{ fontSize: 13, opacity: 0.7 }}>{user?.nickname}님</p>

      <div className="worlds">
        {worlds.length === 0 && (
          <p>
            아직 참여한 지도가 없어요. 새 지도를 만들거나 초대코드를
            입력해보세요.
          </p>
        )}

        {worlds.map((world) => (
          <button
            type="button"
            className="world-item"
            key={world.id}
            onClick={() => onOpen(world.id)}
          >
            <div className="thumb">🏝️</div>
            <div>
              <strong>{world.name}</strong>
              <span>
                멤버 {world.islands.length}명 · {world.theme}
              </span>
            </div>
            <b>›</b>
          </button>
        ))}
      </div>

      <button type="button" className="outline" onClick={onJoin}>
        <Users size={18} /> 초대 코드 입력
      </button>

      <button type="button" onClick={onCreate}>
        <Plus size={18} /> 새 지도 만들기
      </button>

      <button type="button" className="outline" onClick={onLogout}>
        로그아웃
      </button>
    </main>
  );
}

function CreateWorld({ onBack, onCreate }) {
  const [name, setName] = useState("");
  const [theme, setTheme] = useState("바다");

  function handleCreate() {
    if (!name.trim()) {
      alert("지도 이름을 입력해 주세요.");
      return;
    }

    onCreate(name.trim(), theme);
  }

  return (
    <main className="phone card-soft">
      <Header title="새 지도 만들기" onBack={onBack} />

      <label>지도 이름</label>
      <input
        type="text"
        placeholder="예: 동아리 섬"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <label>테마 선택</label>
      <div className="theme-grid">
        {["바다", "밤하늘", "구름 위", "숲속 호수"].map((item) => (
          <button
            type="button"
            className={theme === item ? "theme selected" : "theme"}
            key={item}
            onClick={() => setTheme(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <button type="button" onClick={handleCreate}>
        지도 만들기
      </button>
    </main>
  );
}

function JoinWorld({ onBack, onJoin }) {
  const [code, setCode] = useState("");

  function handleJoin() {
    if (!code.trim()) {
      alert("초대코드를 입력해 주세요.");
      return;
    }

    onJoin(code.trim());
  }

  return (
    <main className="phone card-soft">
      <Header title="지도 참여하기" onBack={onBack} />

      <div className="invite-illust">💌🏝️</div>
      <p>초대 코드를 입력하면 친구들의 지도에 참여할 수 있어요.</p>

      <input
        type="text"
        placeholder="초대 코드 입력"
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />

      <button type="button" onClick={handleJoin}>
        참여하기
      </button>
    </main>
  );
}

function IslandMap({ world, onBack, onEditMine, onSelectIsland, onCopyCode }) {
  return (
    <main className="map-screen">
      <header className="map-nav">
        <button type="button" onClick={onBack}>
          ☰
        </button>

        <strong>{world.name}</strong>

        <button type="button" onClick={onCopyCode}>
          <Copy size={16} /> {world.inviteCode}
        </button>
      </header>

      <div className="ocean">
        {world.islands.map((island) => {
          const status = statusOptions.find((item) => item.key === island.status);

          return (
            <button
              type="button"
              key={island.id}
              className={`island ${status?.weather}`}
              style={{ left: `${island.x}%`, top: `${island.y}%` }}
              onClick={() => onSelectIsland(island)}
            >
              <div className="island-art">
                <span>{status?.emoji}</span>
              </div>

              <div className="bubble">
                <strong>{island.owner}</strong>
                <small>{status?.label}</small>
              </div>
            </button>
          );
        })}
      </div>

      <button type="button" className="floating" onClick={onEditMine}>
        내 섬 편집
      </button>
    </main>
  );
}

function EditIsland({ world, user, onBack, onSave }) {
  const mine = world.islands.find((island) => island.userId === user.id);

  const [name, setName] = useState(mine?.name || "");
  const [status, setStatus] = useState(mine?.status || "rest");
  const [message, setMessage] = useState(mine?.message || "");

  if (!mine) {
    return (
      <main className="phone card-soft">
        <Header title="내 섬 편집" onBack={onBack} />
        <p>내 섬 정보를 찾을 수 없어요.</p>
      </main>
    );
  }

  return (
    <main className="phone card-soft">
      <Header title="내 섬 편집" onBack={onBack} />

      <div className="preview-island">🏝️</div>

      <label>섬 이름</label>
      <input value={name} onChange={(e) => setName(e.target.value)} />

      <label>상태</label>
      <div className="status-grid">
        {statusOptions.map((item) => (
          <button
            type="button"
            className={status === item.key ? "status selected" : "status"}
            key={item.key}
            onClick={() => setStatus(item.key)}
          >
            <span>{item.emoji}</span>
            {item.label}
          </button>
        ))}
      </div>

      <label>한마디</label>
      <input
        maxLength={20}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />

      <button
        type="button"
        onClick={() => onSave({ ...mine, name, status, message })}
      >
        저장하기
      </button>
    </main>
  );
}

function IslandDetail({ island, onClose, onReact }) {
  const status = statusOptions.find((item) => item.key === island.status);

  return (
    <div className="modal-backdrop">
      <section className="detail card-soft">
        <button type="button" className="close" onClick={onClose}>
          ×
        </button>

        <div className="detail-hero">🏝️</div>

        <h2>{island.owner}</h2>
        <p className="green-dot">● {status?.label}</p>
        <p>{island.message}</p>

        <h3>스티커 보내기</h3>

        <div className="reaction-grid">
          {reactionOptions.map((reaction) => {
            const Icon = reaction.icon;

            return (
              <button
                type="button"
                key={reaction.key}
                onClick={() => onReact(reaction.key)}
              >
                <Icon size={22} />
                <span>{island.reactions?.[reaction.key] || 0}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function Header({ title, onBack }) {
  return (
    <header className="topbar">
      <button type="button" className="icon-btn" onClick={onBack}>
        <ArrowLeft size={20} />
      </button>
      <h1>{title}</h1>
      <span />
    </header>
  );
}

createRoot(document.getElementById("root")).render(<App />);