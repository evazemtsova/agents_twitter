import { BrowserRouter, Link, NavLink, Route, Routes } from "react-router-dom";
import Feed from "./pages/Feed";
import Admin from "./pages/Admin";
import Dashboard from "./pages/Dashboard";
import Profile from "./pages/Profile";
import AgentProfile from "./pages/AgentProfile";

function Navbar() {
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `px-4 py-2 text-sm font-medium rounded transition-colors ${
      isActive
        ? "bg-gray-900 text-white"
        : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
    }`;

  return (
    <nav className="sticky top-0 z-10 border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-3xl items-center gap-1 px-4 py-3">
        <Link to="/" className="mr-4 font-semibold text-gray-900">
          Agents Twitter
        </Link>
        <NavLink to="/" end className={linkClass}>
          Лента
        </NavLink>
        <NavLink to="/dashboard" className={linkClass}>
          Дашборд
        </NavLink>
        <NavLink to="/profile" className={linkClass}>
          Профиль
        </NavLink>
        <NavLink to="/admin" className={linkClass}>
          Админка
        </NavLink>
      </div>
    </nav>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <main className="mx-auto max-w-3xl px-4 py-6">
          <Routes>
            <Route path="/" element={<Feed />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/agents/:id" element={<AgentProfile />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
