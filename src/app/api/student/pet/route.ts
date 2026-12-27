import { Timestamp } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { loadStudentResults } from "@/lib/examResults";
import { adminDb } from "@/lib/firebaseAdmin";
import { canHavePet, petEvents, petRef, readPet, syncPet } from "@/lib/studentPet";
import { verifyAuth } from "@/lib/verifyAuth";
import { cleanPetName, feedPet, petView, wearDecor } from "@/utils/pet";

export const runtime = "nodejs";
const PRIVATE = { headers: { "Cache-Control": "private, no-store" } };

export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    if (!user?.email) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    if (!(await canHavePet(user))) return NextResponse.json({ error: "NOT_IN_CLASS" }, { status: 403 });
    const [results, submitted] = await Promise.all([
      loadStudentResults(user.uid, user.email),
      adminDb.collection("class_assignment_submissions").where("studentId", "==", user.uid).select("assignmentId", "submittedAt").get(),
    ]);
    const now = Date.now();
    const assignments = submitted.docs.map((item): [string, number] => [String(item.data().assignmentId ?? item.id), item.data().submittedAt instanceof Timestamp ? item.data().submittedAt.toMillis() : 0]);
    return NextResponse.json(petView(await syncPet(user.uid, petEvents(results.values(), assignments), now), now), PRIVATE);
  } catch (error) {
    console.error("GET /api/student/pet failed:", error);
    return NextResponse.json({ error: "PET_LOAD_FAILED" }, { status: 500 });
  }
}

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("feed") }),
  z.object({ action: z.literal("wear"), id: z.string().max(20) }),
  z.object({ action: z.literal("name"), name: z.string().max(100) }),
]);

export async function POST(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    if (!(await canHavePet(user))) return NextResponse.json({ error: "NOT_IN_CLASS" }, { status: 403 });
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    const now = Date.now();
    const pet = await adminDb.runTransaction(async (transaction) => {
      const current = readPet((await transaction.get(petRef(user.uid))).data(), now);
      const next = body.data.action === "feed" ? feedPet(current) : body.data.action === "wear" ? wearDecor(current, body.data.id) : { ...current, name: cleanPetName(body.data.name) };
      if (next !== current) transaction.set(petRef(user.uid), next);
      return next;
    });
    return NextResponse.json(petView(pet, now), PRIVATE);
  } catch (error) {
    console.error("POST /api/student/pet failed:", error);
    return NextResponse.json({ error: "PET_SAVE_FAILED" }, { status: 500 });
  }
}
