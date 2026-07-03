import { createBrowserRouter } from 'react-router-dom'
import AppLanding from './App.tsx'
import DemoPage from './routes/shared/DemoPage.tsx'
import NotFound from './routes/shared/NotFound.tsx'
import AdminDashboard from './routes/admin/AdminDashboard.tsx'
import AdminEvent from './routes/admin/AdminEvent.tsx'
import { SessionManagementPage } from './routes/admin/SessionManagementPage.tsx'
import ScreenView from './routes/screen/ScreenView.tsx'
import MobileView from './routes/mobile/MobileView.tsx'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLanding />,
    errorElement: <NotFound />
  },
  {
    path: '/demo',
    element: <DemoPage />
  },
  {
    path: '/admin',
    element: <AdminDashboard />
  },
  {
    path: '/admin/event/:eventId',
    element: <AdminEvent />
  },
  {
    path: '/admin/event/:eventId/sessions',
    element: <SessionManagementPage />
  },
  {
    path: '/screen/:eventId',
    element: <ScreenView />
  },
  {
    path: '/mobile/:eventId',
    element: <MobileView />
  },
  {
    path: '*',
    element: <NotFound />
  }
])
