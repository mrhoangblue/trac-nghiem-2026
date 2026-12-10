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
import {
  doc,
  getDoc,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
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
  const [sysCheck, setSysCheck] = useState<{ uid: string; ok: boolean } | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  // Keep a stable ref so route-guard effects always see fresh values
  const stateRef = useRef({ user, userProfile, loading, pathname });
  useEffect(() => {
    stateRef.current = { user, userProfile, loading, pathname };
  });

  // ── Fetch / upsert user profile from Firestore ─────────────────────────────
  const fetchProfile = useCallback(async (firebaseUser: User): Promise<UserProfile | null> => {
    const ref = doc(db, "users", firebaseUser.uid);

    // Regular user: fetch doc, return null if incomplete
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as UserProfile;
    return isProfileComplete(data) ? data : null;
  }, []);

  // ── Public refreshProfile (called after onboarding submit) ─────────────────
  const refreshProfile = useCallback(async () => {
    const { user: currentUser } = stateRef.current;
    if (!currentUser) return;
    const profile = await fetchProfile(currentUser);
    setUserProfile(profile);
  }, [fetchProfile]);

  // ── Auth state listener ────────────────────────────────────────────────────
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setUserProfile(null);
        setLoading(false);
        return;
      }
      const profile = await fetchProfile(firebaseUser);
      setUserProfile(profile);
      setLoading(false);
    });
    return unsub;
  }, [fetchProfile]);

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
    if (!userProfile) {
      router.replace("/onboarding");
    }
  }, [loading, user, userProfile, pathname, router, isSystemAdmin]);

  // ── Route guard: profile complete + on /onboarding → redirect home ─────────
  useEffect(() => {
    if (loading) return;
    if (!user || !userProfile) return;
    if (pathname === "/onboarding") {
      router.replace("/");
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
    try { window.sessionStorage.removeItem("system-admin-landed"); } catch { /* bỏ qua */ }
    signOut(auth).catch((err) => console.error("signOut error:", err));
  };

  const isAdmin = userProfile?.role === "admin";
  const isMod = userProfile?.role === "mod" || userProfile?.role === "admin";

  // Show loading screen while Firebase auth resolves
  const publicPage = pathname === "/" || pathname.startsWith("/de-thi/");
  if (loading && !publicPage) return <LoadingScreen />;

  return (
    <AuthContext.Provider
      value={{ user, userProfile, loading, isAdmin, isMod, isSystemAdmin, login, logout, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}
