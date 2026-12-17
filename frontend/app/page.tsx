"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight, BookOpen, CalendarClock, CheckCircle2, Clock3, Code2, Link2, LogOut,
  MessageCircle, Plus, Search, ShieldCheck, Sparkles, Star, UserCircle2, Users, Video,
} from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

type Role = "mentor" | "student";
type User = {
  id: number; email: string; role: Role; full_name?: string | null; headline?: string | null;
  bio?: string | null; skills?: string | null; timezone?: string; hourly_rate?: number | null;
  is_available?: boolean; rating?: number | null; review_count?: number;
};
type Session = { id: number; mentor_id: number; student_id: number | null; status: string; title?: string; scheduled_at?: string | null; created_at: string; duration_minutes: number };
type Mentor = User & { rating?: number | null; review_count?: number; sessions_completed?: number };
type Slot = { id: number; starts_at: string; ends_at: string; duration_minutes: number };
type Conversation = { user: User | null; last_message: string; last_at: string; unread: number };

async function api(path: string, token: string, init?: RequestInit) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { detail?: string }).detail || "Request failed");
  return data;
}

function fmt(value?: string | null) {
  if (!value) return "No time set";
  return new Date(value).toLocaleString();
}

export default function Home() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<Role>("student");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedMentor, setSelectedMentor] = useState<number | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [skill, setSkill] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [newSlotStart, setNewSlotStart] = useState("");
  const [newSlotEnd, setNewSlotEnd] = useState("");
  const [dmRecipient, setDmRecipient] = useState<number | "">("");
  const [dmText, setDmText] = useState("");
  const [scheduleWhen, setScheduleWhen] = useState("");
  const [scheduleDuration, setScheduleDuration] = useState(60);
  const [scheduleStudent, setScheduleStudent] = useState("");
  const [profile, setProfile] = useState({ full_name: "", headline: "", bio: "", skills: "", timezone: "UTC", hourly_rate: "" });

  const token = () => localStorage.getItem("token") || "";

  async function loadDashboard(t: string) {
    const me = (await api("/api/me", t)) as User;
    setUser(me);
    setProfile({
      full_name: me.full_name || "",
      headline: me.headline || "",
      bio: me.bio || "",
      skills: me.skills || "",
      timezone: me.timezone || "UTC",
      hourly_rate: me.hourly_rate?.toString() || "",
    });
    const sessionRows = (await api("/api/sessions", t)) as Session[];
    setSessions(sessionRows);
    const convoRows = (await api("/api/conversations", t)) as Conversation[];
    setConversations(convoRows);
    if (me.role === "student") {
      const mentorRows = (await api("/api/mentors?available_only=false", t)) as Mentor[];
      setMentors(mentorRows);
    } else {
      const mentorRows = (await api("/api/mentors?available_only=false", t)) as Mentor[];
      setMentors(mentorRows);
      const slotRows = (await api(`/api/mentors/${me.id}/availability`, t)) as Slot[];
      setSlots(slotRows);
    }
  }

  useEffect(() => {
    const t = localStorage.getItem("token");
    if (t) loadDashboard(t).catch((e) => setError(e.message || "Could not connect to API"));
  }, []);

  async function auth(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const body = mode === "register" ? { email, password, role, full_name: fullName || null } : { email, password };
      const data = await api(endpoint, "", { method: "POST", body: JSON.stringify(body) });
      localStorage.setItem("token", (data as { access_token: string }).access_token);
      await loadDashboard((data as { access_token: string }).access_token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/me/profile", token(), {
        method: "PUT",
        body: JSON.stringify({
          ...profile,
          hourly_rate: profile.hourly_rate ? Number(profile.hourly_rate) : null,
        }),
      });
      setNotice("Profile saved.");
      await loadDashboard(token());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save profile");
    }
  }

  async function addSlot(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/me/availability", token(), {
        method: "POST",
        body: JSON.stringify({ starts_at: new Date(newSlotStart).toISOString(), ends_at: new Date(newSlotEnd).toISOString() }),
      });
      setNewSlotStart(""); setNewSlotEnd("");
      setNotice("Availability slot added.");
      await loadDashboard(token());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add slot");
    }
  }

  async function loadMentorSlots(mentorId: number) {
    setSelectedMentor(mentorId);
    try {
      const rows = (await api(`/api/mentors/${mentorId}/availability`, token())) as Slot[];
      setSlots(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load availability");
    }
  }

  async function bookSlot(slotId: number) {
    if (!selectedMentor) return;
    try {
      const session = (await api("/api/sessions/create", token(), {
        method: "POST",
        body: JSON.stringify({ mentor_id: selectedMentor, slot_id: slotId, title: "Booked mentoring session" }),
      })) as Session;
      setNotice(`Session #${session.id} booked.`);
      await loadDashboard(token());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not book session");
    }
  }

  async function createMentorSession(e: React.FormEvent) {
    e.preventDefault();
    try {
      const session = (await api("/api/sessions/create", token(), {
        method: "POST",
        body: JSON.stringify({
          scheduled_at: scheduleWhen ? new Date(scheduleWhen).toISOString() : null,
          duration_minutes: scheduleDuration,
          student_id: scheduleStudent ? Number(scheduleStudent) : null,
          title: "Mentoring session",
        }),
      })) as Session;
      router.push(`/session/${session.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create session");
    }
  }

  async function joinByCode(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d+$/.test(joinCode)) { setError("Enter the numeric room code."); return; }
    try {
      await api(`/api/sessions/join?session_id=${joinCode}`, token(), { method: "POST" });
      router.push(`/session/${joinCode}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join session");
    }
  }

  async function sendDirectMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!dmRecipient || !dmText.trim()) return;
    try {
      await api("/api/messages", token(), { method: "POST", body: JSON.stringify({ recipient_id: dmRecipient, message: dmText }) });
      setDmText("");
      setNotice("Message sent.");
      await loadDashboard(token());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send message");
    }
  }

  async function searchMentors(e: React.FormEvent) {
    e.preventDefault();
    try {
      const rows = (await api(`/api/mentors?q=${encodeURIComponent(search)}&skill=${encodeURIComponent(skill)}&available_only=false`, token())) as Mentor[];
      setMentors(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    }
  }

  if (!user) {
    return (
      <main className="min-h-screen grid lg:grid-cols-2">
        <section className="hidden lg:flex bg-[#171529] text-white p-14 flex-col justify-between">
          <div className="flex gap-3 items-center font-semibold"><Sparkles /> MentorSpace</div>
          <div>
            <p className="text-violet-300">ONE-ON-ONE MENTORSHIP</p>
            <h1 className="text-5xl font-semibold leading-tight mt-5">Make your next<br />breakthrough,<br /><span className="text-violet-300">together.</span></h1>
            <p className="text-white/60 mt-6 max-w-lg">Live coding, video, scheduling, goals, notes, and mentor discovery in one focused workspace.</p>
            <div className="flex gap-6 mt-8 text-sm text-white/80"><span>Live code</span><span>Video</span><span>Booking</span><span>Reviews</span></div>
          </div>
          <span className="text-white/40">Built for real 1-on-1 learning.</span>
        </section>
        <section className="grid place-items-center p-6 bg-[radial-gradient(circle_at_top,#f3f0ff,#f7f7fb_45%)]">
          <form onSubmit={auth} className="w-full max-w-md space-y-4 bg-white border rounded-3xl p-8 shadow-sm">
            <h2 className="text-3xl font-semibold">{mode === "login" ? "Welcome back" : "Create account"}</h2>
            <p className="text-gray-500">{mode === "login" ? "Sign in to continue." : "Join as a mentor or student."}</p>
            {mode === "register" && <label className="block text-sm">Name<input value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-2 w-full rounded-xl border p-3" /></label>}
            <label className="block text-sm">Email<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-2 w-full rounded-xl border p-3" /></label>
            <label className="block text-sm">Password<input required minLength={8} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-2 w-full rounded-xl border p-3" /></label>
            {mode === "register" && <label className="block text-sm">Role<select value={role} onChange={(e) => setRole(e.target.value as Role)} className="mt-2 w-full rounded-xl border p-3"><option value="student">Student</option><option value="mentor">Mentor</option></select></label>}
            {error && <p className="text-red-600 text-sm">{error}</p>}
            <button disabled={loading} className="w-full rounded-xl bg-violet-600 text-white p-3 font-medium">{loading ? "Please wait" : mode === "login" ? "Sign in" : "Create account"}</button>
            <p className="text-sm text-center">{mode === "login" ? "New here?" : "Already registered?"} <button type="button" onClick={() => setMode(mode === "login" ? "register" : "login")} className="text-violet-700 font-medium">{mode === "login" ? "Sign up" : "Sign in"}</button></p>
          </form>
        </section>
      </main>
    );
  }

  const upcoming = sessions.filter((s) => s.status !== "ended").slice(0, 6);
  const completed = sessions.filter((s) => s.status === "ended").length;

  return (
    <main className="min-h-screen bg-[#f7f7fb]">
      <header className="bg-white/90 backdrop-blur border-b sticky top-0 z-10">
        <div className="max-w-7xl mx-auto p-4 flex justify-between items-center gap-4">
          <div className="flex gap-3 items-center font-semibold"><Sparkles className="text-violet-600" /> MentorSpace</div>
          <div className="flex items-center gap-4 text-sm"><span className="hidden md:inline text-gray-600">{user.email} · {user.role}</span><button onClick={() => { localStorage.removeItem("token"); setUser(null); }} className="flex items-center gap-2 text-gray-700"><LogOut size={18} /> Logout</button></div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-6 md:py-10 space-y-6">
        {error && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 p-3 text-sm">{error}</div>}
        {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 p-3 text-sm">{notice}</div>}

        <section className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-violet-700 text-sm font-bold tracking-wide">YOUR WORKSPACE</p>
            <h1 className="text-3xl md:text-4xl font-semibold mt-2">Good to see you, {(user.full_name || user.email.split("@")[0])}</h1>
            <p className="text-gray-600 mt-2">Manage sessions, profile, and mentoring work in one place.</p>
          </div>
          {user.role === "student" && <form onSubmit={joinByCode} className="flex gap-2"><input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="Room code" className="border rounded-xl px-3 py-2 bg-white" /><button className="bg-violet-600 text-white rounded-xl px-4 py-2 flex items-center gap-2"><Link2 size={16} /> Join</button></form>}
        </section>

        <section className="grid md:grid-cols-4 gap-4">
          {[
            [Users, "Role", user.role],
            [Video, "Upcoming sessions", String(upcoming.length)],
            [CheckCircle2, "Completed", String(completed)],
            [Star, "Mentor rating", user.rating ? `${user.rating} (${user.review_count || 0})` : "No reviews yet"],
          ].map(([Icon, label, value]: any) => (
            <div key={label} className="bg-white border rounded-2xl p-5"><Icon className="text-violet-600" /><p className="text-gray-500 text-sm mt-4">{label}</p><p className="font-semibold capitalize mt-1">{value}</p></div>
          ))}
        </section>

        <section className="grid lg:grid-cols-[1.1fr_.9fr] gap-6">
          <div className="space-y-6">
            <div className="bg-white border rounded-2xl p-5">
              <div className="flex items-center justify-between gap-4 mb-4"><h2 className="text-xl font-semibold">Sessions</h2>{user.role === "mentor" && <span className="text-sm text-gray-500">Create instant or scheduled sessions</span>}</div>
              {user.role === "mentor" && (
                <form onSubmit={createMentorSession} className="mb-5 grid md:grid-cols-4 gap-3 items-end">
                  <label className="text-sm">Start time<input type="datetime-local" value={scheduleWhen} onChange={(e) => setScheduleWhen(e.target.value)} className="mt-2 w-full border rounded-lg p-2" /></label>
                  <label className="text-sm">Duration<select value={scheduleDuration} onChange={(e) => setScheduleDuration(Number(e.target.value))} className="mt-2 w-full border rounded-lg p-2"><option value={30}>30 min</option><option value={60}>60 min</option><option value={90}>90 min</option><option value={120}>120 min</option></select></label>
                  <label className="text-sm">Student ID (optional)<input value={scheduleStudent} onChange={(e) => setScheduleStudent(e.target.value)} className="mt-2 w-full border rounded-lg p-2" placeholder="e.g. 12" /></label>
                  <button className="bg-violet-600 text-white rounded-lg px-4 py-2 flex items-center justify-center gap-2"><Plus size={16} /> Create session</button>
                </form>
              )}
              {sessions.length === 0 ? (
                <div className="text-center p-10 border border-dashed rounded-2xl"><ShieldCheck className="mx-auto text-violet-600" /><p className="mt-3 text-gray-600">No sessions yet.</p></div>
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {sessions.map((s) => (
                    <article key={s.id} className="border rounded-2xl p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold">{s.title || `Session #${s.id}`}</p>
                          <p className="text-xs text-gray-500 mt-1">Room #{s.id} · {s.duration_minutes} min</p>
                        </div>
                        <span className="text-xs bg-gray-100 rounded-full px-2 py-1 capitalize">{s.status}</span>
                      </div>
                      <p className="text-sm text-gray-600 mt-3 flex gap-2 items-center"><Clock3 size={14} /> {fmt(s.scheduled_at || s.created_at)}</p>
                      <button onClick={() => router.push(`/session/${s.id}`)} className="mt-4 text-violet-700 font-medium flex items-center gap-2">Open <ArrowRight size={16} /></button>
                    </article>
                  ))}
                </div>
              )}
            </div>

            {user.role === "student" && (
              <div className="bg-white border rounded-2xl p-5">
                <div className="flex items-center justify-between mb-4"><h2 className="text-xl font-semibold">Find a mentor</h2><span className="text-sm text-gray-500">Search, inspect, and book</span></div>
                <form onSubmit={searchMentors} className="grid md:grid-cols-[1fr_1fr_auto] gap-3 mb-4">
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, headline, bio" className="border rounded-lg p-2" />
                  <input value={skill} onChange={(e) => setSkill(e.target.value)} placeholder="Skill (e.g. Python)" className="border rounded-lg p-2" />
                  <button className="bg-gray-900 text-white rounded-lg px-4 py-2 flex items-center gap-2 justify-center"><Search size={16} /> Search</button>
                </form>
                <div className="grid md:grid-cols-2 gap-4">
                  {mentors.map((mentor) => (
                    <article key={mentor.id} className="border rounded-2xl p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold">{mentor.full_name || mentor.email}</p>
                          <p className="text-sm text-gray-600">{mentor.headline || "Mentor"}</p>
                        </div>
                        <div className="text-sm text-amber-600 flex items-center gap-1"><Star size={14} /> {mentor.rating ?? "New"}</div>
                      </div>
                      <p className="text-sm text-gray-600 mt-3 line-clamp-2">{mentor.bio || "No bio yet."}</p>
                      <p className="text-xs text-gray-500 mt-2">Skills: {mentor.skills || "Not listed"}</p>
                      <div className="flex gap-2 mt-4">
                        <button onClick={() => loadMentorSlots(mentor.id)} className="text-violet-700 text-sm font-medium">View availability</button>
                        <button onClick={() => { setDmRecipient(mentor.id); setNotice(`Recipient set to ${mentor.full_name || mentor.email}`); }} className="text-gray-700 text-sm">Message</button>
                      </div>
                    </article>
                  ))}
                </div>
                {selectedMentor && (
                  <div className="mt-5 border-t pt-4">
                    <h3 className="font-semibold mb-3">Available slots</h3>
                    {slots.length === 0 ? <p className="text-sm text-gray-500">No open slots for this mentor.</p> : (
                      <div className="grid md:grid-cols-2 gap-3">
                        {slots.map((slot) => (
                          <button key={slot.id} onClick={() => bookSlot(slot.id)} className="text-left border rounded-xl p-3 hover:border-violet-300">
                            <p className="font-medium">{fmt(slot.starts_at)}</p>
                            <p className="text-sm text-gray-500">{slot.duration_minutes} minutes</p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {user.role === "mentor" && (
              <div className="bg-white border rounded-2xl p-5">
                <h2 className="text-xl font-semibold mb-4">Availability</h2>
                <form onSubmit={addSlot} className="grid md:grid-cols-[1fr_1fr_auto] gap-3 mb-4 items-end">
                  <label className="text-sm">Starts<input type="datetime-local" required value={newSlotStart} onChange={(e) => setNewSlotStart(e.target.value)} className="mt-2 w-full border rounded-lg p-2" /></label>
                  <label className="text-sm">Ends<input type="datetime-local" required value={newSlotEnd} onChange={(e) => setNewSlotEnd(e.target.value)} className="mt-2 w-full border rounded-lg p-2" /></label>
                  <button className="bg-violet-600 text-white rounded-lg px-4 py-2 flex items-center gap-2 justify-center"><CalendarClock size={16} /> Add slot</button>
                </form>
                <div className="space-y-2">
                  {slots.length === 0 ? <p className="text-sm text-gray-500">No upcoming open slots.</p> : slots.map((slot) => (
                    <div key={slot.id} className="border rounded-xl p-3 flex justify-between gap-3 text-sm"><span>{fmt(slot.starts_at)} → {new Date(slot.ends_at).toLocaleTimeString()}</span><span className="text-gray-500">{slot.duration_minutes} min</span></div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-6">
            <div className="bg-white border rounded-2xl p-5">
              <h2 className="text-xl font-semibold mb-4">Profile</h2>
              <form onSubmit={saveProfile} className="space-y-3">
                <label className="block text-sm">Full name<input value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} className="mt-1 w-full border rounded-lg p-2" /></label>
                <label className="block text-sm">Headline<input value={profile.headline} onChange={(e) => setProfile({ ...profile, headline: e.target.value })} className="mt-1 w-full border rounded-lg p-2" placeholder="e.g. Senior Frontend Engineer" /></label>
                <label className="block text-sm">Skills / topics<input value={profile.skills} onChange={(e) => setProfile({ ...profile, skills: e.target.value })} className="mt-1 w-full border rounded-lg p-2" placeholder="React, Python, SQL" /></label>
                <label className="block text-sm">Bio<textarea value={profile.bio} onChange={(e) => setProfile({ ...profile, bio: e.target.value })} className="mt-1 w-full border rounded-lg p-2 min-h-24" /></label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm">Timezone<input value={profile.timezone} onChange={(e) => setProfile({ ...profile, timezone: e.target.value })} className="mt-1 w-full border rounded-lg p-2" /></label>
                  <label className="block text-sm">Hourly rate<input value={profile.hourly_rate} onChange={(e) => setProfile({ ...profile, hourly_rate: e.target.value })} className="mt-1 w-full border rounded-lg p-2" placeholder="USD" /></label>
                </div>
                <button className="bg-gray-900 text-white rounded-lg px-4 py-2">Save profile</button>
              </form>
            </div>

            <div className="bg-white border rounded-2xl p-5">
              <h2 className="text-xl font-semibold mb-4 flex items-center gap-2"><MessageCircle size={18} /> Messages</h2>
              <form onSubmit={sendDirectMessage} className="space-y-3 mb-4">
                <select value={dmRecipient} onChange={(e) => setDmRecipient(e.target.value ? Number(e.target.value) : "")} className="w-full border rounded-lg p-2">
                  <option value="">Select recipient</option>
                  {mentors.filter((m) => m.id !== user.id).map((m) => <option key={m.id} value={m.id}>{m.full_name || m.email} ({m.role})</option>)}
                </select>
                <textarea value={dmText} onChange={(e) => setDmText(e.target.value)} className="w-full border rounded-lg p-2 min-h-24" placeholder="Ask a question or share context before a session..." />
                <button className="bg-violet-600 text-white rounded-lg px-4 py-2">Send message</button>
              </form>
              <div className="space-y-3">
                {conversations.length === 0 ? <p className="text-sm text-gray-500">No conversations yet.</p> : conversations.map((c, i) => (
                  <div key={i} className="border rounded-xl p-3">
                    <div className="flex justify-between gap-3"><p className="font-medium text-sm">{c.user?.full_name || c.user?.email || "User"}</p>{c.unread > 0 && <span className="text-xs bg-violet-100 text-violet-700 rounded-full px-2 py-0.5">{c.unread} new</span>}</div>
                    <p className="text-sm text-gray-600 mt-1 line-clamp-2">{c.last_message}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border rounded-2xl p-5">
              <h2 className="text-lg font-semibold mb-3">What this platform includes</h2>
              <ul className="space-y-2 text-sm text-gray-700">
                {[
                  [Code2, "Real-time shared editor with cursor sync + snapshots"],
                  [Video, "1-on-1 video with mute/camera/screen share"],
                  [CalendarClock, "Mentor availability and slot booking"],
                  [BookOpen, "Session goals, notes, resources, whiteboard"],
                  [UserCircle2, "Mentor profiles, discovery, reviews"],
                ].map(([Icon, text]: any) => <li key={text} className="flex gap-2"><Icon size={16} className="text-violet-600 mt-0.5" /> <span>{text}</span></li>)}
              </ul>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
