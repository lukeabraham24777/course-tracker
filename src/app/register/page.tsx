import AuthForm from "@/components/auth-form";
import { googleEnabled } from "@/lib/auth";
export default function Page() {
  return <AuthForm mode="register" google={googleEnabled} />;
}
