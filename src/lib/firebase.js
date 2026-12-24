import { initializeFirestore } from "firebase/firestore";
import { app, auth } from "./firebaseAuth";

// Automatically fall back to long polling when WebChannel is blocked or
// interrupted by a proxy, browser extension, VPN or managed school network.
const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

export { auth, db };
