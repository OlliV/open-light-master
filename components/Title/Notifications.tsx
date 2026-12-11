import { BatteryLevel } from 'components/BatteryLevel';
import { Alert, IconPopover, type Severity, Text } from 'components/ui';
import { useGlobalState } from 'lib/global';
import { Bell, Gauge, Sun } from 'lucide-react';
import { type ReactNode, useState } from 'react';

type Notification = {
	severity: Severity;
	icon?: ReactNode;
	permanent?: boolean; // can't be cleared with X, i.e. action is mandatory
	text: string;
};

function useLm3Alerts(): Notification[] {
	const [btDevice_lm3] = useGlobalState('btDevice_lm3');
	const [battLevel] = useGlobalState('res_battery_level');
	const [saturated] = useGlobalState('res_lm_saturated');

	if (!btDevice_lm3) {
		return [
			{
				severity: 'error',
				icon: <Gauge />,
				text: 'LM3 not connected',
			},
		];
	}

	const alerts: Notification[] = [];
	if (saturated.length > 0) {
		alerts.push({
			severity: 'error',
			icon: <Sun />,
			permanent: true, // Disappears automatically once the sensor is no longer saturated.
			text: `Sensor saturated (${saturated.map((l) => `${l} nm`).join(', ')}). Measurements are invalid; reduce the light level.`,
		});
	}
	if (battLevel >= 0 && battLevel <= 20) {
		alerts.push({
			severity: 'warning',
			icon: <BatteryLevel batteryLevel={battLevel} />,
			text: 'Low battery',
		});
	}
	return alerts;
}

function useNotifications(): [Notification[], (notification: Notification) => void] {
	const lm3Alerts = useLm3Alerts();
	const [clearedNotifications, setClearedNotifications] = useState<string[]>([]);
	const notifications: Notification[] = [...lm3Alerts].filter(({ text }) => !clearedNotifications.includes(text));
	const clearNotification = (notification: Notification) =>
		setClearedNotifications([...clearedNotifications, notification.text]);

	return [notifications, clearNotification];
}

export default function Notifications() {
	const [notifications, clearNotification] = useNotifications();

	return (
		<IconPopover
			label={`Notifications (${notifications.length})`}
			icon={<Bell />}
			badge={notifications.length}
			className="olm-notifications"
		>
			{notifications.length ? (
				notifications.map((msg) => (
					<Alert
						icon={msg.icon}
						severity={msg.severity}
						onClose={msg.permanent ? undefined : () => clearNotification(msg)}
						key={msg.text}
					>
						{msg.text}
					</Alert>
				))
			) : (
				<Text muted style={{ padding: 8 }}>
					No notifications
				</Text>
			)}
		</IconPopover>
	);
}
