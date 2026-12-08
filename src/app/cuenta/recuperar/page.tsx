import { EmailVerification } from "@/components/email-code-flow";
export const metadata = {
  title: "Recuperar contraseña",
  robots: { index: false },
};
export default function Page() {
  return <EmailVerification purpose="recovery" />;
}
