import { lazy, Suspense } from 'react';
import {
  createBrowserRouter, createRoutesFromElements, Navigate, Outlet, Route, RouterProvider, ScrollRestoration,
  useLocation, useParams,
} from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { Layout } from './components/layout/Layout';
import { UpdatePrompt } from './components/ui/UpdatePrompt';
import Login from './pages/Login';
import Register from './pages/Register';
import ResetPassword from './pages/ResetPassword';
import Admin from './pages/Admin';
import AddRecipe from './pages/AddRecipe';
import RecipeView from './pages/RecipeView';
import SharedRecipe from './pages/SharedRecipe';
import RecipeEdit from './pages/RecipeEdit';
import MyRecipes from './pages/MyRecipes';
import MyCollections from './pages/MyCollections';
import CollectionView from './pages/CollectionView';
import CollectionEdit from './pages/CollectionEdit';
import Settings from './pages/Settings';
import SettingsPreferences from './pages/SettingsPreferences';
import SettingsApiKeys from './pages/SettingsApiKeys';
import TagManagement from './pages/TagManagement';
import ShoppingList from './pages/ShoppingList';
import NotFound from './pages/NotFound';
import { seedDeepLinkHistory } from './utils/navigation';

// Scalar ships its own renderer and is far larger than the rest of the app, so
// the docs page is split out — nobody pays for it until they open it.
const ApiDocs = lazy(() => import('./pages/ApiDocs'));

function RequireAuth({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const location = useLocation();
  if (!user) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  return <>{children}</>;
}

/** Holds what every page shares: the update banner and scroll restoration. */
function Root() {
  return (
    <>
      <UpdatePrompt />
      {/* New pages open at the top; Back and Forward return to where you were. */}
      <ScrollRestoration />
      <Outlet />
    </>
  );
}

// The same route renders a different recipe after /recipes/a → /recipes/b
// (Back from a duplicate, say); a fresh instance keeps the scaler, the
// "have at home" ticks and the share link from carrying over.
function KeyedRecipeView() {
  const { id } = useParams<{ id: string }>();
  return <RecipeView key={id} />;
}

// Must run before the router reads the history it starts from.
seedDeepLinkHistory();

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<Root />}>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/admin" element={<Admin />} />
      <Route path="/shared/:token" element={<SharedRecipe />} />
      {/* Public: how to authenticate should be readable without being signed in. */}
      <Route
        path="/api-docs"
        element={
          <Suspense fallback={null}>
            <ApiDocs />
          </Suspense>
        }
      />
      <Route
        path="/"
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/recipes" replace />} />
        <Route path="recipes" element={<MyRecipes />} />
        <Route path="recipes/add" element={<AddRecipe />} />
        <Route path="recipes/:id" element={<KeyedRecipeView />} />
        <Route path="recipes/:id/edit" element={<RecipeEdit />} />
        <Route path="collections" element={<MyCollections />} />
        <Route path="collections/shared" element={<Navigate to="/collections" replace />} />
        <Route path="collections/:id" element={<CollectionView />} />
        <Route path="collections/:id/edit" element={<CollectionEdit />} />
        <Route path="shopping" element={<ShoppingList />} />
        <Route path="settings" element={<Settings />} />
        <Route path="settings/preferences" element={<SettingsPreferences />} />
        <Route path="settings/api-keys" element={<SettingsApiKeys />} />
        <Route path="settings/tags" element={<TagManagement />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Route>
  )
);

export default function App() {
  return <RouterProvider router={router} />;
}
