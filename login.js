(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const form = $("#loginForm");
  const identityInput = $("#loginIdentity");
  const passwordInput = $("#loginPassword");
  const confirmPasswordInput = $("#confirmPassword");
  const submitButton = $("#loginSubmit");
  const submitText = $("#loginSubmitText");
  const message = $("#loginMessage");
  let client = null;
  let signupMode = false;
  let recoveryMode = new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery";

  function showMessage(text, isError) {
    message.textContent = text;
    message.classList.toggle("error", Boolean(isError));
    message.hidden = false;
  }

  function setSignupMode(enabled) {
    signupMode = enabled;
    $("#loginTitle").textContent = enabled ? "Do'kon ochish" : "Xush kelibsiz";
    $("#loginSubtitle").textContent = enabled
      ? "Email bilan ro'yxatdan o'ting. Har bir do'konning katalogi alohida saqlanadi."
      : "Email yoki yordamchi ID va parol bilan kiring.";
    $("#identityLabel").textContent = enabled ? "Email manzili" : "Sotuvchi ID yoki email";
    identityInput.type = enabled ? "email" : "text";
    identityInput.placeholder = enabled ? "Sizning emailingiz" : "Masalan, 12345";
    identityInput.autocomplete = enabled ? "email" : "username";
    $("#storeNameField").hidden = !enabled;
    $("#storeName").required = enabled;
    $("#confirmPasswordField").hidden = !enabled;
    confirmPasswordInput.required = enabled;
    passwordInput.placeholder = enabled ? "Kamida 8 ta belgi" : "Parolingizni kiriting";
    passwordInput.autocomplete = enabled ? "new-password" : "current-password";
    $("#forgotPassword").hidden = enabled || recoveryMode;
    $("#sessionNote").hidden = enabled;
    $("#modePrompt").textContent = enabled ? "Hisobingiz bormi?" : "Yangi do'kon ochmoqchimisiz?";
    $("#modeToggle").textContent = enabled ? "Kirish" : "Ro'yxatdan o'tish";
    $("#loginHelpText").textContent = enabled
      ? "Ro'yxatdan o'tgach, yordamchilaringiz uchun 5 xonali ID yarating."
      : "Yordamchi ID'sini do'kon egasi beradi.";
    submitText.textContent = enabled ? "Do'kon yaratish" : "Tizimga kirish";
    message.hidden = true;
  }

  function setRecoveryMode(enabled) {
    recoveryMode = enabled;
    setSignupMode(false);
    $("#loginTitle").textContent = enabled ? "Yangi parol o'rnating" : "Xush kelibsiz";
    $("#identityLabel").textContent = "Email manzili";
    $("#loginSubtitle").textContent = enabled ? "Hisobingiz uchun yangi parol tanlang." : "Email yoki yordamchi ID va parol bilan kiring.";
    $("#loginIdentity").closest("label").hidden = enabled;
    $("#forgotPassword").hidden = enabled;
    $("#modePrompt").hidden = enabled;
    $("#modeToggle").hidden = enabled;
    $("#loginHelpText").hidden = enabled;
    passwordInput.placeholder = enabled ? "Yangi parolni kiriting" : "Parolingizni kiriting";
    passwordInput.autocomplete = enabled ? "new-password" : "current-password";
    submitText.textContent = enabled ? "Yangi parolni saqlash" : "Tizimga kirish";
  }

  function setBusy(busy, text) {
    submitButton.disabled = busy || !client;
    submitText.textContent = text;
  }

  function toAuthEmail(identity) {
    const value = identity.trim().toLowerCase();
    if (value.includes("@")) return value;
    if (!/^\d{5}$/.test(value)) {
      throw new Error("Yordamchi ID'si aynan 5 ta raqamdan iborat bo'lishi kerak.");
    }
    const hostname = new URL(window.GILAM_SUPABASE_CONFIG.url).hostname;
    return `${value}@${hostname}`;
  }

  async function verifySellerAndOpenApp(user) {
    const { data: staff, error } = await client
      .from("staff")
      .select("active")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) {
      await client.auth.signOut();
      throw new Error("Do'kon ruxsatini tekshirib bo'lmadi. Supabase sozlamalarini tekshiring.");
    }
    if (!staff || staff.active !== true) {
      await client.auth.signOut();
      showMessage("Bu hisobga do'kon katalogi uchun ruxsat berilmagan.", true);
      return;
    }
    window.location.replace("index.html");
  }

  async function initialize() {
    const config = window.GILAM_SUPABASE_CONFIG || {};
    if (!config.url || !config.anonKey) {
      showMessage("Supabase sozlanmagan. supabase-config.js faylini tekshiring.", true);
      return;
    }
    client = await window.gilamSupabaseClientReady;
    if (!client) {
      showMessage("Supabase clientini ishga tushirib bo'lmadi.", true);
      return;
    }
    setBusy(false, recoveryMode ? "Yangi parolni saqlash" : "Tizimga kirish");
    if (recoveryMode) setRecoveryMode(true);
    client.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
    });
    if (new URLSearchParams(window.location.search).get("reason") === "inactive") {
      showMessage("Bu hisobga do'kon katalogi uchun ruxsat berilmagan.", true);
    }
  }

  $("#modeToggle").addEventListener("click", () => {
    setSignupMode(!signupMode);
    identityInput.closest("label").hidden = false;
    identityInput.value = "";
    passwordInput.value = "";
    confirmPasswordInput.value = "";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!client) return;
    const password = passwordInput.value;
    if (password.length < (signupMode ? 8 : 6)) {
      showMessage(signupMode ? "Parol kamida 8 ta belgidan iborat bo'lishi kerak." : "Parol kamida 6 ta belgidan iborat bo'lishi kerak.", true);
      return;
    }
    if (signupMode && password !== confirmPasswordInput.value) {
      showMessage("Kiritilgan parollar bir xil emas.", true);
      return;
    }

    setBusy(true, signupMode ? "Do'kon yaratilmoqda..." : recoveryMode ? "Saqlanmoqda..." : "Tekshirilmoqda...");
    message.hidden = true;
    try {
      if (signupMode) {
        const email = identityInput.value.trim().toLowerCase();
        const storeName = $("#storeName").value.trim();
        const redirectTo = new URL("login.html", window.location.href).href;
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            data: { account_type: "owner", store_name: storeName },
            emailRedirectTo: redirectTo
          }
        });
        if (error) throw error;
        if (!data.user) throw new Error("Ro'yxatdan o'tish javobi olinmadi. Qayta urinib ko'ring.");
        if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          showMessage("Bu emailda hisob mavjud. Email va parol bilan kiring.", true);
          return;
        }
        if (data.session && data.user) {
          await verifySellerAndOpenApp(data.user);
        } else {
          setSignupMode(false);
          identityInput.value = email;
          passwordInput.value = "";
          confirmPasswordInput.value = "";
          showMessage("Agar bu yangi email bo'lsa, tasdiqlash xati yuborildi. Emailni tasdiqlagach, shu email bilan kiring.", false);
        }
        return;
      }

      let user;
      if (recoveryMode) {
        const { data, error } = await client.auth.updateUser({ password });
        if (error) throw error;
        user = data.user;
      } else {
        const { data, error } = await client.auth.signInWithPassword({
          email: toAuthEmail(identityInput.value),
          password
        });
        if (error) throw error;
        user = data.user;
      }
      await verifySellerAndOpenApp(user);
    } catch (error) {
      console.error("Ro'yxatdan o'tish/kirishda xatolik:", error);
      showMessage(error.message || "Amalni bajarib bo'lmadi. Qayta urinib ko'ring.", true);
    } finally {
      setBusy(false, signupMode ? "Do'kon yaratish" : recoveryMode ? "Yangi parolni saqlash" : "Tizimga kirish");
    }
  });

  $("#forgotPassword").addEventListener("click", async () => {
    if (!client) {
      showMessage("Supabase bilan ulanish tayyor emas.", true);
      return;
    }
    const identity = identityInput.value.trim();
    if (!identity) {
      showMessage("Avval email manzilingizni kiriting.", true);
      identityInput.focus();
      return;
    }
    if (!identity.includes("@")) {
      showMessage("Yordamchi ID parolini tiklash uchun do'kon egasiga murojaat qiling.", true);
      return;
    }
    const button = $("#forgotPassword");
    button.disabled = true;
    try {
      const redirectTo = new URL("login.html", window.location.href).href;
      const { error } = await client.auth.resetPasswordForEmail(identity.toLowerCase(), { redirectTo });
      if (error) throw error;
      showMessage("Parolni tiklash havolasi emailga yuborildi. Email kelmasa, administratorga murojaat qiling.", false);
    } catch (error) {
      console.error("Parolni tiklash havolasini yuborib bo'lmadi:", error);
      showMessage("Parolni tiklab bo'lmadi. Supabase email va URL sozlamalarini tekshiring.", true);
    } finally {
      button.disabled = false;
    }
  });

  $("#showPassword").addEventListener("click", () => {
    const reveal = passwordInput.type === "password";
    passwordInput.type = reveal ? "text" : "password";
    $("#showPassword").setAttribute("aria-label", reveal ? "Parolni yashirish" : "Parolni ko'rsatish");
  });

  initialize().catch((error) => {
    console.error("Kirish sahifasini yuklab bo'lmadi:", error);
    showMessage("Supabase ulanishini tekshirib bo'lmadi.", true);
  });
})();
