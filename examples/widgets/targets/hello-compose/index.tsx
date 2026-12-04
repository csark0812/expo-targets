import { Button, Column, Text } from '@expo/ui/jetpack-compose';
import { createTarget } from 'expo-targets';

type HelloComposeProps = {
  message?: string;
  taps?: number;
};

/**
 * Android expo-ui widget (`android.widgetType: "expo-ui"`). Renders through
 * expo-widgets' widget runtime, so the layout uses Jetpack Compose components.
 * Update it from the app with `helloCompose.setData({ message })`.
 */
function HelloComposeLayout(props: HelloComposeProps) {
  'widget';
  const taps = props.taps ?? 0;
  return (
    <Column>
      <Text>Hello Compose</Text>
      <Text>{props.message ?? 'No message yet'}</Text>
      <Text>{`taps:${taps}`}</Text>
      <Button
        onClick={
          (() => ({
            message: props.message ?? 'tapped',
            taps: taps + 1,
          })) as () => void
        }
      >
        <Text>Bump</Text>
      </Button>
    </Column>
  );
}

export const helloCompose = createTarget('HelloCompose', HelloComposeLayout);
