import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'

// shadcn/ui New York AlertDialog，样式沿用项目的普通 CSS。
export const AlertDialog = AlertDialogPrimitive.Root
export const AlertDialogTrigger = AlertDialogPrimitive.Trigger

interface Props {
  title: string
  description: string
  action: string
  onConfirm: () => void
}

export function AlertDialogContent({ title, description, action, onConfirm }: Props) {
  return <AlertDialogPrimitive.Portal>
    <AlertDialogPrimitive.Overlay className="alert-dialog-overlay" />
    <AlertDialogPrimitive.Content className="alert-dialog-content">
      <div className="alert-dialog-header">
        <AlertDialogPrimitive.Title>{title}</AlertDialogPrimitive.Title>
        <AlertDialogPrimitive.Description>{description}</AlertDialogPrimitive.Description>
      </div>
      <div className="alert-dialog-footer">
        <AlertDialogPrimitive.Cancel>取消</AlertDialogPrimitive.Cancel>
        <AlertDialogPrimitive.Action className="destructive" onClick={onConfirm}>{action}</AlertDialogPrimitive.Action>
      </div>
    </AlertDialogPrimitive.Content>
  </AlertDialogPrimitive.Portal>
}
