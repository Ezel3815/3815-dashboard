export type ControlButtonConfig = {
    icon: string;
    action: (data?: any) => void;
    disabled?: (data: any) => boolean;
    title?: string;
    danger?: boolean;
};
