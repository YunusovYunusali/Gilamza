import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return respond(405, { error: "Faqat POST so'rovi qabul qilinadi." });
  }

  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const secretKeysValue = Deno.env.get("SUPABASE_SECRET_KEYS");
  let secretKey = "";

  if (secretKeysValue) {
    try {
      const secretKeys = JSON.parse(secretKeysValue);
      secretKey = typeof secretKeys.default === "string" ? secretKeys.default : "";
    } catch (error) {
      console.error("Supabase secret key sozlamasini o'qib bo'lmadi:", error);
      return respond(500, { error: "Edge Function server sozlamasini tekshiring." });
    }
  } else {
    secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  }

  if (!token) return respond(401, { error: "Admin hisobiga kiring." });
  if (!supabaseUrl || !secretKey) {
    console.error("Edge Function uchun Supabase server kaliti sozlanmagan.");
    return respond(500, { error: "Edge Function server sozlamasini tekshiring." });
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await adminClient.auth.getUser(token);
  if (userError || !userData.user) {
    return respond(401, { error: "Admin sessiyasi yaroqsiz. Qayta kiring." });
  }

  const { data: adminStaff, error: staffError } = await adminClient
    .from("staff")
    .select("active, role, store_id")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (staffError) {
    console.error("Admin huquqini tekshirib bo'lmadi:", staffError.code);
    return respond(500, { error: "Admin huquqini tekshirib bo'lmadi." });
  }
  if (!adminStaff || adminStaff.active !== true || adminStaff.role !== "admin" || !adminStaff.store_id) {
    return respond(403, { error: "Yordamchi qo'shish uchun admin huquqi kerak." });
  }

  let payload: Record<string, unknown>;
  try {
    const body: unknown = await request.json();
    if (!isRecord(body)) {
      return respond(400, { error: "So'rov ma'lumotlari noto'g'ri." });
    }
    payload = body;
  } catch {
    return respond(400, { error: "So'rov ma'lumotlari noto'g'ri." });
  }

  const loginId = typeof payload.id === "string" ? payload.id.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  if (!/^\d{5}$/.test(loginId)) {
    return respond(400, { error: "Yordamchi ID'si aynan 5 ta raqamdan iborat bo'lishi kerak." });
  }
  if (password.length < 8 || password.length > 72) {
    return respond(400, { error: "Parol 8–72 ta belgidan iborat bo'lishi kerak." });
  }

  const email = `${loginId}@${new URL(supabaseUrl).hostname}`;
  const { data: createdUser, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { login_id: loginId },
  });
  if (createError || !createdUser.user) {
    console.error("Yordamchi Auth hisobini yaratib bo'lmadi:", createError && createError.code);
    return respond(409, { error: "Bu ID avvaldan mavjud yoki yangi hisob yaratilmadi." });
  }

  const { error: insertError } = await adminClient.from("staff").insert({
    user_id: createdUser.user.id,
    store_id: adminStaff.store_id,
    login_id: loginId,
    role: "seller",
    active: true,
  });
  if (insertError) {
    const { error: cleanupError } = await adminClient.auth.admin.deleteUser(createdUser.user.id);
    if (cleanupError) {
      console.error("Yordamchi yozuvi saqlanmagach Auth hisobini tozalab bo'lmadi:", cleanupError.code);
    }
    console.error("Yordamchi ruxsatini saqlab bo'lmadi:", insertError.code);
    return respond(409, { error: "Yordamchi ID'si saqlanmadi. ID band emasligini tekshiring." });
  }

  return respond(201, { id: loginId });
});
