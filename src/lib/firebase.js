import { connectFirestoreEmulator, initializeFirestore } from "firebase/firestore";
import { app, auth, emulator } from "./firebaseAuth";

// Automatically fall back to long polling when WebChannel is blocked or
// interrupted by a proxy, browser extension, VPN or managed school network.
const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});
if (emulator) connectFirestoreEmulator(db, "127.0.0.1", 8282);

export { auth, db };
