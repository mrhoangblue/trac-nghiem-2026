"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import {
  onAuthStateChanged,
  User,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { auth } from "@/lib/firebaseAuth";
import { clearViews } from "@/lib/viewCache";
import { clearReturnPath, readReturnPath, rememberReturnPath } from "@/utils/returnPath";
import { useRouter, usePathname } from "next/navigation";
import { EXAM_FONT_SCALE, resolveUserSettings, type UserSettings } from "@/utils/userSettings";

// ── Constants ─────────────────────────────────────────────────────────────────


// Routes that bypass the profile-complete guard
const OPEN_ROUTES = ["/onboarding"];

// ── Types ─────────────────────────────────────────────────────────────────────

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  school: string;
  role: "admin" | "mod" | "student" | "pending_teacher";
  /** Bắt buộc với luồng đăng ký giáo viên — dùng tìm kiếm */
  phoneNumber?: string;
  searchKeywords?: string[];
  class?: string;
  /** Giáo viên tự chọn: Thầy hoặc Cô. */
  honorific?: string;
  /** Ảnh tự tải lên ở trang Tài khoản; nếu trống dùng ảnh Google. */
  avatarUrl?: string;
  avatarKey?: string;
  /** Xem resolveUserSettings() để đọc kèm giá trị mặc định. */
  settings?: Partial<UserSettings>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface AuthContextValue {
  user: User | null;
  userProfile: UserProfile | null;
  loading: boolean;
  /** Hồ sơ đã được máy chủ xác nhận trong lần mở này (không chỉ là bản lưu trên máy). */
  profileFresh: boolean;
  isAdmin: boolean;
  isMod: boolean;
  /** Tài khoản quản trị hệ thống (máy chủ xác nhận). null: đang kiểm tra. */
  isSystemAdmin: boolean | null;
  /** SAFARI: plain function — must not be async so popup opens inside gesture */
  login: () => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

// ── Context ───────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth phải được dùng bên trong <AuthProvider>");
  return ctx;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function isProfileComplete(data: Partial<UserProfile> | null | undefined): boolean {
  if (!data?.role || !data.fullName?.trim() || !data.school?.trim()) return false;
  if (
    data.role === "pending_teacher" &&
    !(typeof data.phoneNumber === "string" && data.phoneNumber.trim())
  ) {
    return false;
  }
  return true;
}

const PROFILE_KEY = "profile:v1";

/** Bản hồ sơ lưu trên máy để mở app là vào ngay; quyền thật vẫn do máy chủ kiểm tra ở từng API. */
function readCachedProfile(uid: string): UserProfile | null {
  try {
    const cached = JSON.parse(window.localStorage.getItem(PROFILE_KEY) ?? "null") as UserProfile | null;
    return cached?.uid === uid && isProfileComplete(cached) ? cached : null;
  } catch {
    return null;
  }
}

function cacheProfile(profile: UserProfile | null) {
  try {
    if (profile) window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    else window.localStorage.removeItem(PROFILE_KEY);
  } catch { /* localStorage bị chặn: lần sau tải lại từ máy chủ */ }
}

function ProfileErrorScreen({ onRetry, onLogout }: { onRetry: () => void; onLogout: () => void }) {
  return (
    <div role="alert" className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center">
      <p className="font-display text-xl font-extrabold text-gray-900">Chưa tải được hồ sơ của bạn</p>
      <p className="max-w-sm text-sm leading-6 text-gray-600">Kiểm tra kết nối mạng rồi thử lại. Nếu vẫn không được, tài khoản có thể đang bị khoá, hãy báo giáo viên.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={onRetry} className="edu-btn min-h-12 rounded-xl px-6 text-sm font-semibold text-white">Thử lại</button>
        <button type="button" onClick={onLogout} className="min-h-12 rounded-xl border border-gray-300 bg-white px-6 text-sm font-semibold text-gray-700">Đăng xuất</button>
      </div>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-50">
      <div className="relative w-12 h-12">
        <div className="absolute inset-0 rounded-full border-4 border-brand-100" />
        <div className="absolute inset-0 rounded-full border-4 border-brand-500 border-t-transparent animate-spin" />
      </div>
      <p className="text-gray-400 text-sm animate-pulse">Đang tải…</p>
    </div>
  );
}

// ── Provider ──────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileFresh, setProfileFresh] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const [sysCheck, setSysCheck] = useState<{ uid: string; ok: boolean } | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  // Keep a stable ref so route-guard effects always see fresh values
  const stateRef = useRef({ user, userProfile, loading, pathname });
  useEffect(() => {
    stateRef.current = { user, userProfile, loading, pathname };
  });

  // ── Hồ sơ người dùng, đọc qua API để khung chung không phải tải Firestore ──
  const fetchProfile = useCallback(async (firebaseUser: User): Promise<UserProfile | null> => {
    const request = async (forceRefresh: boolean) => fetch("/api/profile", {
      headers: { Authorization: `Bearer ${await firebaseUser.getIdToken(forceRefresh)}` },
      cache: "no-store",
    });
    let response = await request(false);
    if (!response.ok) response = await request(response.status === 401);
    if (response.status === 401) throw new Error("PROFILE_DENIED");
    if (!response.ok) throw new Error("PROFILE_LOAD_FAILED");
    const { profile } = await response.json() as { profile: UserProfile | null };
    return isProfileComplete(profile) ? profile : null;
  }, []);

  const loadProfile = useCallback(async (firebaseUser: User) => {
    const cached = readCachedProfile(firebaseUser.uid);
    if (cached) {
      setUserProfile(cached);
      setLoading(false);
    }
    try {
      const profile = await fetchProfile(firebaseUser);
      if (auth.currentUser?.uid !== firebaseUser.uid) return; // đã đổi tài khoản trong lúc tải
      cacheProfile(profile);
      setUserProfile((current) => (JSON.stringify(current) === JSON.stringify(profile) ? current : profile));
      setProfileFresh(true);
      setProfileError(false);
    } catch (error) {
      console.error("Load profile failed:", error);
      const denied = error instanceof Error && error.message === "PROFILE_DENIED";
      if (auth.currentUser?.uid === firebaseUser.uid && (denied || !cached)) {
        if (denied) cacheProfile(null);
        setProfileError(true);
      }
    }
    setLoading(false);
  }, [fetchProfile]);

  // ── Public refreshProfile (called after onboarding submit) ─────────────────
  const refreshProfile = useCallback(async () => {
    const { user: currentUser } = stateRef.current;
    if (!currentUser) return;
    const profile = await fetchProfile(currentUser);
    cacheProfile(profile);
    setUserProfile(profile);
    setProfileFresh(true);
    setProfileError(false);
  }, [fetchProfile]);

  // ── Auth state listener ────────────────────────────────────────────────────
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setProfileFresh(false);
      setProfileError(false);
      if (!firebaseUser) {
        // Đăng xuất (kể cả ở tab khác): không để lại dữ liệu cho người dùng sau.
        cacheProfile(null);
        clearViews();
        setUserProfile(null);
        setLoading(false);
        return;
      }
      setUserProfile((current) => (current?.uid === firebaseUser.uid ? current : null));
      setLoading(true);
      void loadProfile(firebaseUser);
    });
    return unsub;
  }, [loadProfile]);

  // Cỡ chữ đề theo cài đặt tài khoản (.exam-reading nhân với --exam-scale).
  const examFontScale = resolveUserSettings(userProfile?.settings).examFontScale;
  useEffect(() => {
    document.documentElement.style.setProperty("--exam-scale", String(EXAM_FONT_SCALE[examFontScale]));
  }, [examFontScale]);

  // ── Tài khoản quản trị hệ thống: máy chủ xác nhận, bỏ qua chọn vai trò ────
  useEffect(() => {
    if (loading || !user) return;
    let cancelled = false;
    void (async () => {
      let ok = false;
      try {
        const response = await fetch("/api/system/me", { headers: { Authorization: `Bearer ${await user.getIdToken()}` }, cache: "no-store" });
        ok = response.ok;
      } catch { /* mất mạng: coi như người dùng thường */ }
      if (!cancelled) setSysCheck({ uid: user.uid, ok });
    })();
    return () => { cancelled = true; };
  }, [loading, user]);
  const isSystemAdmin: boolean | null = !user ? false : sysCheck?.uid === user.uid ? sysCheck.ok : null;

  // Vừa đăng nhập: vào thẳng khu quản trị một lần mỗi phiên trình duyệt, sau đó vẫn xem được trang người học.
  useEffect(() => {
    if (isSystemAdmin !== true) return;
    if (pathname !== "/" && pathname !== "/onboarding") return;
    try {
      if (window.sessionStorage.getItem("system-admin-landed")) return;
      window.sessionStorage.setItem("system-admin-landed", "1");
    } catch { /* sessionStorage bị chặn: chỉ chuyển hướng mỗi lần mở trang chủ */ }
    router.replace("/system");
  }, [isSystemAdmin, pathname, router]);

  // ── Route guard: profile incomplete → force /onboarding ───────────────────
  useEffect(() => {
    if (loading) return;
    if (!user) return;
    if (isSystemAdmin !== false) return; // đang kiểm tra hoặc là quản trị hệ thống: không ép chọn vai trò
    if (OPEN_ROUTES.includes(pathname)) return; // already there — don't loop
    if (pathname.startsWith("/system")) return; // khu quản trị hệ thống không cần hồ sơ học sinh/giáo viên
    if (profileError) return; // lỗi mạng không có nghĩa là chưa có hồ sơ
    if (!userProfile) {
      rememberReturnPath(pathname);
      router.replace("/onboarding");
    }
  }, [loading, user, userProfile, pathname, router, isSystemAdmin, profileError]);

  // ── Route guard: profile complete + on /onboarding → về chỗ đang dở, hoặc trang chủ ─
  useEffect(() => {
    if (loading) return;
    if (!user || !userProfile) return;
    if (pathname === "/onboarding") {
      router.replace(readReturnPath() ?? "/");
    } else {
      clearReturnPath();
    }
  }, [loading, user, userProfile, pathname, router]);

  // ── Auth actions ──────────────────────────────────────────────────────────
  /**
   * SAFARI FIX: login MUST be a plain (non-async) function so that
   * signInWithPopup is called synchronously within the user-gesture event
   * handler. Safari's popup blocker kills popups opened after ANY async
   * boundary (even a single microtask from `async/await`).
   *
   * onAuthStateChanged handles the result — no need to await here.
   */
  const login = () => {
    signInWithPopup(auth, new GoogleAuthProvider()).catch((err) => {
      // Silently ignore user-cancelled / popup-closed errors
      if (err?.code !== "auth/popup-closed-by-user") {
        console.error("signInWithPopup error:", err);
      }
    });
  };

  const logout = () => {
    clearReturnPath();
    try { window.sessionStorage.removeItem("system-admin-landed"); } catch { /* bỏ qua */ }
    signOut(auth).catch((err) => console.error("signOut error:", err));
  };

  const isAdmin = userProfile?.role === "admin";
  const isMod = userProfile?.role === "mod" || userProfile?.role === "admin";

  // Show loading screen while Firebase auth resolves
  const publicPage = pathname === "/" || pathname.startsWith("/de-thi/");
  if (loading && !publicPage) return <LoadingScreen />;
  if (profileError && user && !publicPage && !pathname.startsWith("/system")) {
    return <ProfileErrorScreen onLogout={logout} onRetry={() => { setProfileError(false); setLoading(true); void loadProfile(user); }} />;
  }

  return (
    <AuthContext.Provider
      value={{ user, userProfile, loading, profileFresh, isAdmin, isMod, isSystemAdmin, login, logout, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}
