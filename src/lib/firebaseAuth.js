import { initializeApp, getApps } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyB1-brKGr7zI5uZr9qTi3xXxmg_ldzYvsg",
  authDomain: "test-website-5779f.firebaseapp.com",
  projectId: "test-website-5779f",
  storageBucket: "test-website-5779f.firebasestorage.app",
  messagingSenderId: "615559473876",
  appId: "1:615559473876:web:10b704d15b0f03d7442941",
  measurementId: "G-SS9SLRDH4M"
};

// Khởi tạo Firebase (kiểm tra để tránh lỗi khởi tạo nhiều lần trong Next.js)
// Kiểm thử trên máy: NEXT_PUBLIC_FIREBASE_EMULATOR=<projectId giả> chuyển hẳn sang Firebase giả lập, không chạm dữ liệu thật.
const emulator = process.env.NODE_ENV !== "production" ? process.env.NEXT_PUBLIC_FIREBASE_EMULATOR : undefined;
if (emulator) firebaseConfig.projectId = emulator;
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
// Tách khỏi Firestore: trang học sinh chỉ cần đăng nhập, không phải tải thêm bộ Firestore.
const auth = getAuth(app);
if (emulator && !auth.emulatorConfig) {
  connectAuthEmulator(auth, "http://127.0.0.1:9299", { disableWarnings: true });
  if (typeof window !== "undefined") window.dangNhapThu = (email, password) => signInWithEmailAndPassword(auth, email, password);
}

export { app, auth, emulator };
