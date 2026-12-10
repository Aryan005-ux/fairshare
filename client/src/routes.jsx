import { ProtectedRoute, PublicOnlyRoute } from './components/layout/routeGuards.jsx';
import { AppLayout } from './components/layout/AppLayout.jsx';
import { AuthLayout } from './components/layout/AuthLayout.jsx';
import { GroupLayout } from './components/groups/GroupLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import RouteErrorPage from './pages/RouteErrorPage.jsx';
import ExpensesTab from './pages/group/ExpensesTab.jsx';
import BalancesTab from './pages/group/BalancesTab.jsx';
import SettlementsTab from './pages/group/SettlementsTab.jsx';
import MembersTab from './pages/group/MembersTab.jsx';

/**
 * Route table, exported as plain data so tests can mount it with createMemoryRouter.
 *
 *   /login, /register                     → only when logged out
 *   /                                     → dashboard
 *   /groups/:groupId[/balances|settlements|members]
 *   /profile
 */
export const routes = [
  {
    path: '/',
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <PublicOnlyRoute />,
        children: [
          {
            element: <AuthLayout />,
            children: [
              { path: 'login', element: <LoginPage /> },
              { path: 'register', element: <RegisterPage /> },
            ],
          },
        ],
      },
      {
        element: <ProtectedRoute />,
        children: [
          {
            element: <AppLayout />,
            children: [
              { index: true, element: <DashboardPage /> },
              { path: 'profile', element: <ProfilePage /> },
              {
                path: 'groups/:groupId',
                element: <GroupLayout />,
                children: [
                  { index: true, element: <ExpensesTab /> },
                  { path: 'balances', element: <BalancesTab /> },
                  { path: 'settlements', element: <SettlementsTab /> },
                  { path: 'members', element: <MembersTab /> },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
