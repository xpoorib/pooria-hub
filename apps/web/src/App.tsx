import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { Spinner } from './components/ui';

const Home = lazy(() => import('./pages/Home'));
const Packages = lazy(() => import('./pages/Packages'));
const PackageDetail = lazy(() => import('./pages/PackageDetail'));
const Publish = lazy(() => import('./pages/Publish'));
const Playground = lazy(() => import('./pages/Playground'));
const Docs = lazy(() => import('./pages/Docs'));
const Community = lazy(() => import('./pages/Community'));
const DiscussionPage = lazy(() => import('./pages/Discussion'));
const NewDiscussion = lazy(() => import('./pages/NewDiscussion'));
const Learn = lazy(() => import('./pages/Learn'));
const LessonPage = lazy(() => import('./pages/Lesson'));
const Projects = lazy(() => import('./pages/Projects'));
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'));
const Ecosystem = lazy(() => import('./pages/Ecosystem'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Settings = lazy(() => import('./pages/Settings'));
const Profile = lazy(() => import('./pages/Profile'));
const Admin = lazy(() => import('./pages/Admin'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Snippets = lazy(() => import('./pages/Snippets'));
const NotFound = lazy(() => import('./pages/NotFound'));

export default function App() {
  return (
    <Layout>
      <Suspense fallback={<div className="py-16"><Spinner label="Loading page…" /></div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/packages" element={<Packages />} />
          <Route path="/packages/:name" element={<PackageDetail />} />
          <Route path="/publish" element={<Publish />} />
          <Route path="/playground" element={<Playground />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="/docs/:slug" element={<Docs />} />
          <Route path="/community" element={<Community />} />
          <Route path="/snippets" element={<Snippets />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/community/new" element={<NewDiscussion />} />
          <Route path="/community/:id" element={<DiscussionPage />} />
          <Route path="/learn" element={<Learn />} />
          <Route path="/learn/:slug" element={<LessonPage />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:slug" element={<ProjectDetail />} />
          <Route path="/ecosystem" element={<Ecosystem />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/u/:username" element={<Profile />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
