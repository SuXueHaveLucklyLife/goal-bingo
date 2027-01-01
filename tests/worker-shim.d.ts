/** 讓測試能直接使用 worker/ 的程式。後端自己的型別由 worker/tsconfig.json 檢查 */
declare module 'cloudflare:workers' {
  export class DurableObject<E> { constructor(ctx: unknown, env: E); ctx: any; env: E }
}
interface Env { SITE: string; VAPID_PUBLIC_KEY: string; VAPID_PRIVATE_KEY: string; REMINDERS: any }
type SubtleCryptoDeriveKeyAlgorithm = any;
