import { EmailVerification } from "@/components/email-code-flow";
export const metadata = { title: "Verificar correo", robots: { index: false } };
export default function Page() {
  return <EmailVerification purpose="signup" />;
}
