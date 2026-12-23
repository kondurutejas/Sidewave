#!/bin/sh
# Run from the repository root on macOS. Requires Swift and ImageMagick.
set -eu
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
master="$tmp/master.png"
rounded="$tmp/rounded.png"
swift -module-cache-path "$tmp/module-cache" scripts/render-svg.swift mobile/assets/sidewave-icon.svg "$tmp/rendered.png"
magick "$tmp/rendered.png" -alpha off -colorspace sRGB "$master"
magick "$master" -define png:color-type=2 mobile/ios/Sidewave/Images.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png
magick "$master" -define png:color-type=2 mobile/assets/sidewave-icon.png
magick -size 1024x1024 xc:none -fill white -draw 'roundrectangle 0,0 1023,1023 210,210' "$tmp/rounded-mask.png"
magick "$master" "$tmp/rounded-mask.png" -alpha off -compose CopyOpacity -composite "$rounded"
magick -size 1024x1024 xc:none -fill white -draw 'circle 512,512 512,0' "$tmp/circle-mask.png"
magick "$master" "$tmp/circle-mask.png" -alpha off -compose CopyOpacity -composite "$tmp/circle.png"
for entry in mdpi:48:288 hdpi:72:432 xhdpi:96:576 xxhdpi:144:864 xxxhdpi:192:1152; do
  density=${entry%%:*}
  sizes=${entry#*:}
  icon=${sizes%%:*}
  splash=${sizes#*:}
  res=mobile/android/app/src/main/res
  magick "$master" -resize "${icon}x${icon}" -quality 95 "$res/mipmap-$density/ic_launcher.webp"
  magick "$tmp/circle.png" -resize "${icon}x${icon}" -quality 95 "$res/mipmap-$density/ic_launcher_round.webp"
  mark=$((splash * 2 / 3))
  magick "$rounded" -resize "${mark}x${mark}" -background none -gravity center -extent "${splash}x${splash}" "$res/drawable-$density/splashscreen_logo.png"
done
for scale in 1 2 3; do
  size=$((100 * scale))
  suffix=""
  if [ "$scale" -gt 1 ]; then suffix="@${scale}x"; fi
  magick "$rounded" -resize "${size}x${size}" "mobile/ios/Sidewave/Images.xcassets/SplashScreen.imageset/splash${suffix}.png"
done
cp mobile/assets/sidewave-icon.svg server/public/admin/sidewave-icon.svg
