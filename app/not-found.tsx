import Link from "next/link";

export default function NotFound() {
  return (
    <main className="notice">
      <h1>There's no model here</h1>
      <p>Check that you copied the whole link.</p>
      <Link className="button primary" href="/">Go to all models</Link>
    </main>
  );
}
