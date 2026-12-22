import { Link } from "react-router-dom";
export default function NotFoundPage({
  provider = false,
}: {
  provider?: boolean;
}) {
  return (
    <main className="text-center py-28">
      <h1 className="text-3xl mb-6">
        {provider ? "This assistant is unavailable" : "Page not found"}
      </h1>
      <Link to="/" className="primary">
        Back to Home
      </Link>
    </main>
  );
}
