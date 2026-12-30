const app =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "https://app.tecler.co.ke");

export const links = {
  signUp: `${app}/sign-up`,
  signIn: `${app}/sign-in`,
  till: `${app}/till`,
};
