import { Toaster } from 'sonner';
import './toaster.css';

export default function AdminToaster() {
  return (
    <Toaster
      position="top-right"
      closeButton
      richColors
      theme="light"
      toastOptions={{
        classNames: {
          toast: 'admin-toast',
          title: 'admin-toast-title',
          description: 'admin-toast-description',
          success: 'admin-toast-success',
          error: 'admin-toast-error',
          warning: 'admin-toast-warning',
          info: 'admin-toast-info',
        },
      }}
    />
  );
}
