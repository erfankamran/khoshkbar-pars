/**
 * کمک‌کنندهٔ ذخیرهٔ نام کاربری (شماره موبایل) و رمز عبور در گذرواژه‌بان مرورگر
 * (Google Password Manager در Chrome/Android، iCloud Keychain و ...)
 *
 * - همیشه در کنار <form method="post" onSubmit=...> و ویژگی‌های استاندارد
 *   name="username" / autoComplete="username" و
 *   name="password" / autoComplete="current-password" | "new-password"
 *   استفاده می‌شود تا حتی در ناوبری SPA بدون رفرش صفحه، دیالوگ «ذخیره رمز» نمایش داده شود.
 */
interface PasswordCredentialCtor {
  new (data: { id: string; password: string; name?: string }): Credential;
}

export async function savePasswordCredential(
  username: string,
  password: string,
  displayName?: string | null
): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const w = window as Window & { PasswordCredential?: PasswordCredentialCtor };
    if (!w.PasswordCredential || !navigator.credentials?.store) return;
    const cred = new w.PasswordCredential({
      id: username,
      password,
      ...(displayName ? { name: displayName } : {}),
    });
    await navigator.credentials.store(cred);
  } catch {
    // مرورگر پشتیبانی نمی‌کند یا کاربر دسترسی را رد کرده — جریان ورود نباید متوقف شود
  }
}
