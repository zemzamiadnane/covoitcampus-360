import { Route, Routes } from 'react-router-dom';
import { Nav, RequireAuth } from './components.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Profile from './pages/Profile.jsx';
import PublishTrip from './pages/PublishTrip.jsx';
import MyTrips from './pages/MyTrips.jsx';
import TripDetail from './pages/TripDetail.jsx';
import AuditLog from './pages/AuditLog.jsx';
import MyBookings from './pages/MyBookings.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import AdminReports from './pages/AdminReports.jsx';

export default function App() {
  return (
    <>
      <a href="#contenu" className="skip-link">Aller au contenu</a>
      <Nav />
      <main id="contenu" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/connexion" element={<Login />} />
          <Route path="/inscription" element={<Register />} />
          <Route path="/profil" element={<RequireAuth><Profile /></RequireAuth>} />
          <Route path="/trajets/:id" element={<RequireAuth><TripDetail /></RequireAuth>} />
          <Route path="/mes-reservations" element={<RequireAuth><MyBookings /></RequireAuth>} />
          <Route path="/publier" element={<RequireAuth role="DRIVER"><PublishTrip /></RequireAuth>} />
          <Route path="/mes-trajets" element={<RequireAuth role="DRIVER"><MyTrips /></RequireAuth>} />
          <Route path="/admin/tableau-de-bord" element={<RequireAuth role="ADMIN"><AdminDashboard /></RequireAuth>} />
          <Route path="/admin/signalements" element={<RequireAuth role="ADMIN"><AdminReports /></RequireAuth>} />
          <Route path="/admin/audit" element={<RequireAuth role="ADMIN"><AuditLog /></RequireAuth>} />
          <Route path="*" element={<section className="card"><h1>Page introuvable</h1></section>} />
        </Routes>
      </main>
    </>
  );
}
