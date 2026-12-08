// @vitest-environment node
// SCRUM-181: Firestore authorization checks against the real security rules.
// Run with: npm run test:integration
// (firebase emulators:exec --only auth,firestore "vitest run --config vitest.integration.config.ts")
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";

// IMPORTANT: This suite evaluates firestore.rules in the Firestore Emulator.
// It must never be pointed at a real Firebase project.
const PROJECT_ID = "demo-wetravel-authz-tests";
const OWNER_UID = "alice";
const OTHER_UID = "mallory";
const POST_ID = "post-1";

let testEnv: RulesTestEnvironment;
type TestFirestore = ReturnType<
  ReturnType<RulesTestEnvironment["authenticatedContext"]>["firestore"]
>;
let ownerDb: TestFirestore;
let otherDb: TestFirestore;
let guestDb: TestFirestore;

function validProfile() {
  return {
    displayName: "Alice Traveler",
    bio: "Collecting sunsets.",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function validPost(authorId = OWNER_UID) {
  return {
    authorId,
    title: "Sunset in Kyoto",
    description: "Golden hour over the temple rooftops.",
    imageUrl: "https://example.test/kyoto.jpg",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function validSave(postId = POST_ID) {
  return { postId, savedAt: serverTimestamp() };
}

/** Seed documents directly, bypassing rules, so each test starts from known state. */
async function seed(path: string, data: Record<string, unknown>) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data);
  });
}

async function seedPost(id = POST_ID, authorId = OWNER_UID) {
  const now = Timestamp.now();
  await seed(`posts/${id}`, {
    authorId,
    title: "Sunset in Kyoto",
    description: "Golden hour over the temple rooftops.",
    imageUrl: "https://example.test/kyoto.jpg",
    createdAt: now,
    updatedAt: now,
  });
}

async function seedProfile(uid = OWNER_UID) {
  const now = Timestamp.now();
  await seed(`users/${uid}`, {
    displayName: "Alice Traveler",
    bio: "",
    createdAt: now,
    updatedAt: now,
  });
}

beforeAll(async () => {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (!emulatorHost) {
    throw new Error(
      "FIRESTORE_EMULATOR_HOST is not set. Run: npm run test:integration",
    );
  }

  const [host, portText] = emulatorHost.split(":");
  const port = Number(portText);
  if (!host || !Number.isInteger(port) || port <= 0) {
    throw new Error(`Invalid FIRESTORE_EMULATOR_HOST: ${emulatorHost}`);
  }

  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host,
      port,
      rules: readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8"),
    },
  });
  ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
  otherDb = testEnv.authenticatedContext(OTHER_UID).firestore();
  guestDb = testEnv.unauthenticatedContext().firestore();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv?.cleanup();
});

describe("users/{uid} profile rules", () => {
  it("lets a user create their own profile with valid fields", async () => {
    await assertSucceeds(setDoc(doc(ownerDb, "users", OWNER_UID), validProfile()));
  });

  it("denies creating a profile for another user", async () => {
    await assertFails(setDoc(doc(otherDb, "users", OWNER_UID), validProfile()));
  });

  it("denies a signed-out visitor creating a profile", async () => {
    await assertFails(setDoc(doc(guestDb, "users", OWNER_UID), validProfile()));
  });

  it("denies unexpected fields such as a self-assigned role", async () => {
    await assertFails(
      setDoc(doc(ownerDb, "users", OWNER_UID), { ...validProfile(), role: "admin" }),
    );
  });

  it("denies a display name shorter than 2 characters", async () => {
    await assertFails(
      setDoc(doc(ownerDb, "users", OWNER_UID), { ...validProfile(), displayName: "A" }),
    );
  });

  it("denies client-supplied timestamps instead of server time", async () => {
    await assertFails(
      setDoc(doc(ownerDb, "users", OWNER_UID), {
        ...validProfile(),
        createdAt: Timestamp.fromMillis(0),
      }),
    );
  });

  it("lets signed-in users read profiles but not signed-out visitors", async () => {
    await seedProfile();
    await assertSucceeds(getDoc(doc(otherDb, "users", OWNER_UID)));
    await assertFails(getDoc(doc(guestDb, "users", OWNER_UID)));
  });

  it("lets the owner update their bio but not another user", async () => {
    await seedProfile();
    const update = { bio: "Updated bio", updatedAt: serverTimestamp() };
    await assertSucceeds(updateDoc(doc(ownerDb, "users", OWNER_UID), update));
    await assertFails(updateDoc(doc(otherDb, "users", OWNER_UID), update));
  });

  it("keeps createdAt immutable on update", async () => {
    await seedProfile();
    await assertFails(
      updateDoc(doc(ownerDb, "users", OWNER_UID), {
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("denies client-side profile deletion, even by the owner", async () => {
    await seedProfile();
    await assertFails(deleteDoc(doc(ownerDb, "users", OWNER_UID)));
  });
});

describe("posts/{postId} rules", () => {
  it("lets a signed-in user create a post as themselves", async () => {
    await assertSucceeds(setDoc(doc(ownerDb, "posts", POST_ID), validPost()));
  });

  it("denies creating a post that impersonates another author", async () => {
    await assertFails(setDoc(doc(otherDb, "posts", POST_ID), validPost(OWNER_UID)));
  });

  it("denies a signed-out visitor creating a post", async () => {
    await assertFails(setDoc(doc(guestDb, "posts", POST_ID), validPost()));
  });

  it("denies an empty title", async () => {
    await assertFails(
      setDoc(doc(ownerDb, "posts", POST_ID), { ...validPost(), title: "" }),
    );
  });

  it("allows anyone, including signed-out visitors, to read posts", async () => {
    await seedPost();
    await assertSucceeds(getDoc(doc(guestDb, "posts", POST_ID)));
  });

  it("lets the author edit content but not another user", async () => {
    await seedPost();
    const update = { title: "Kyoto at dusk", updatedAt: serverTimestamp() };
    await assertSucceeds(updateDoc(doc(ownerDb, "posts", POST_ID), update));
    await assertFails(updateDoc(doc(otherDb, "posts", POST_ID), update));
  });

  it("denies the author transferring ownership of a post", async () => {
    await seedPost();
    await assertFails(
      updateDoc(doc(ownerDb, "posts", POST_ID), {
        authorId: OTHER_UID,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("lets only the author delete a post", async () => {
    await seedPost();
    await assertFails(deleteDoc(doc(otherDb, "posts", POST_ID)));
    await assertSucceeds(deleteDoc(doc(ownerDb, "posts", POST_ID)));
  });
});

describe("users/{uid}/savedPosts/{postId} rules", () => {
  const ownSave = () => doc(ownerDb, "users", OWNER_UID, "savedPosts", POST_ID);

  beforeEach(async () => {
    await seedPost(POST_ID, OTHER_UID);
  });

  it("lets a user save an existing post to their own list", async () => {
    await assertSucceeds(setDoc(ownSave(), validSave()));
    const snapshot = await assertSucceeds(getDoc(ownSave()));
    expect(snapshot.exists()).toBe(true);
    expect(snapshot.data()?.postId).toBe(POST_ID);
  });

  it("lets a user save the same post again (setDoc becomes an update)", async () => {
    await assertSucceeds(setDoc(ownSave(), validSave()));
    await assertSucceeds(setDoc(ownSave(), validSave()));
  });

  it("lets the owner list their saved posts", async () => {
    await assertSucceeds(setDoc(ownSave(), validSave()));
    const snapshot = await assertSucceeds(
      getDocs(collection(ownerDb, "users", OWNER_UID, "savedPosts")),
    );
    expect(snapshot.size).toBe(1);
  });

  it("lets the owner unsave a post", async () => {
    await assertSucceeds(setDoc(ownSave(), validSave()));
    await assertSucceeds(deleteDoc(ownSave()));
  });

  it("lets the owner unsave a post that has since been deleted", async () => {
    await assertSucceeds(setDoc(ownSave(), validSave()));
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await deleteDoc(doc(context.firestore(), "posts", POST_ID));
    });
    await assertSucceeds(deleteDoc(ownSave()));
  });

  it("denies another user reading, listing, writing, or deleting the owner's saves", async () => {
    await assertSucceeds(setDoc(ownSave(), validSave()));
    const intruderRef = doc(otherDb, "users", OWNER_UID, "savedPosts", POST_ID);

    await assertFails(getDoc(intruderRef));
    await assertFails(getDocs(collection(otherDb, "users", OWNER_UID, "savedPosts")));
    await assertFails(setDoc(intruderRef, validSave()));
    await assertFails(deleteDoc(intruderRef));
  });

  it("denies signed-out visitors any access to saved posts", async () => {
    await assertSucceeds(setDoc(ownSave(), validSave()));
    const guestRef = doc(guestDb, "users", OWNER_UID, "savedPosts", POST_ID);

    await assertFails(getDoc(guestRef));
    await assertFails(setDoc(guestRef, validSave()));
    await assertFails(deleteDoc(guestRef));
  });

  it("denies saving a post that does not exist", async () => {
    const ref = doc(ownerDb, "users", OWNER_UID, "savedPosts", "missing-post");
    await assertFails(setDoc(ref, validSave("missing-post")));
  });

  it("denies a postId field that does not match the document id", async () => {
    await seedPost("post-2", OTHER_UID);
    await assertFails(setDoc(ownSave(), validSave("post-2")));
  });

  it("denies unexpected fields", async () => {
    await assertFails(setDoc(ownSave(), { ...validSave(), note: "extra" }));
  });

  it("denies a missing savedAt", async () => {
    await assertFails(setDoc(ownSave(), { postId: POST_ID }));
  });

  it("denies a client-supplied savedAt instead of server time", async () => {
    await assertFails(
      setDoc(ownSave(), { postId: POST_ID, savedAt: Timestamp.fromMillis(0) }),
    );
  });
});
