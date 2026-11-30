import { Text } from 'react-native';
import { studentStyles as s } from '@/features/alumno/components';

export type MapPickerProps = {
  value: { latitud: number; longitud: number } | null;
  onChange: (latitud: number, longitud: number) => void;
  radius: number;
  initialQuery?: string;
};

/** En Android el mapa interactivo no está disponible; se usa el enlace o las coordenadas. */
export function MapPicker(_props: MapPickerProps) {
  return <Text style={s.muted}>El mapa interactivo está disponible en la versión web. Aquí puedes pegar un enlace de Google Maps o las coordenadas.</Text>;
}
