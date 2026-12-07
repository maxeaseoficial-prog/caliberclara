import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      theme="dark"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-popover group-[.toaster]:text-foreground group-[.toaster]:border-border-forte group-[.toaster]:shadow-modal group-[.toaster]:rounded-lg group-[.toaster]:font-sans",
          title: "group-[.toast]:text-sm group-[.toast]:font-medium",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-accent group-[.toast]:text-muted-foreground",
          success: "group-[.toaster]:[&_svg]:text-primary",
          error: "group-[.toaster]:[&_svg]:text-erro",
          warning: "group-[.toaster]:[&_svg]:text-morno",
          info: "group-[.toaster]:[&_svg]:text-frio",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
