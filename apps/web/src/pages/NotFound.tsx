import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <div className="font-mono text-5xl font-bold text-primary">404</div>
      <h1 className="mt-3 text-xl font-semibold">That page does not exist</h1>
      <p className="mt-1 text-sm text-muted">Every statement in POORIA ends with a full stop — this URL does not.</p>
      <div className="mt-5 flex justify-center gap-2">
        <Link to="/" className="btn btn-primary">Home</Link>
        <Link to="/packages" className="btn">Packages</Link>
        <Link to="/docs" className="btn">Docs</Link>
      </div>
    </div>
  );
}
