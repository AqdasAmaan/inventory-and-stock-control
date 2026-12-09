import { Brand } from "../icons";
import { Form } from "../ui";
export default function Login() {
  return (
    <main className="login">
      <Brand />
      <section className="panel">
        <h1>Sign in</h1>
        <Form login label="Sign in">
          <label>
            Email
            <input type="email" name="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
        </Form>
      </section>
    </main>
  );
}
