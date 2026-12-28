import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

/** The faces of `brand/mark.svg` that show: hidden parts would add up where a face is see-through. */
const FACES = [
  ["M8 42L32 54V61L8 49Z", "#0f5b57", 0.75],
  ["M56 42L32 54V61L56 49Z", "#0a4643", 0.5],
  ["M8 42L12.5 39.75L32 49.5L51.5 39.75L56 42L32 54Z", "#177a74", 1],
  ["M8 30.5L32 42.5V49.5L8 37.5Z", "#14827b", 0.75],
  ["M56 30.5L32 42.5V49.5L56 37.5Z", "#0e5f5a", 0.5],
  ["M8 30.5L12.5 28.25L32 38L51.5 28.25L56 30.5L32 42.5Z", "#1ea096", 1],
  ["M8 19L32 31V38L8 26Z", "#1ba396", 0.75],
  ["M56 19L32 31V38L56 26Z", "#127a71", 0.5],
  ["M32 7L56 19L32 31L8 19Z", "#5ad8c8", 1],
] as const;

/** Stark's mark in its own colors, or in one color where it stands in a row of icons. */
export function StarkMark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  const oneColor = props.color !== undefined || props.colorClassName !== undefined;
  return (
    <Svg
      // oxlint-disable-next-line t3code/no-untranslated-copy -- product name
      accessibilityLabel="Stark"
      height={props.height}
      width={(props.height * 48) / 54}
      viewBox="8 7 48 54"
    >
      {FACES.map(([d, fill, opacity]) =>
        oneColor ? (
          <ThemedPath
            key={d}
            d={d}
            color={props.color}
            colorClassName={props.colorClassName}
            fill="currentColor"
            fillOpacity={opacity}
          />
        ) : (
          <Path key={d} d={d} fill={fill} />
        ),
      )}
    </Svg>
  );
}
