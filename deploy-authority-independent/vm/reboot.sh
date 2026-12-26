#!/bin/bash
# Debian x86_64. All filesystem changes are confined to a new scratch directory.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
repo=$(git -C "$here" rev-parse --show-toplevel)
scratch=$(mktemp -d "${DR_WORK:-/workspace}/.fayo-os.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
cd "$scratch"
root=$scratch/disk
ram=$scratch/ram
kernel=${DR_KERNEL:?set DR_KERNEL to the Linux cloud kernel image}
driver=${DR_DRIVER:?set DR_DRIVER to the matching virtio_blk.ko.xz}
busybox=${DR_BUSYBOX:-/usr/bin/busybox}
mkdir -p "$ram"/{bin,proc,sys,dev,guest} "$root"/{usr/bin,bin,lib64,dev,proc,sys,workspace,tmp,full}
cp "$busybox" "$ram/bin/busybox"
ln -s busybox "$ram/bin/sh"
xz -dc "$driver" > "$ram/block.ko"
cat > "$ram/init" <<'INIT'
#!/bin/sh
/bin/busybox --install -s /bin
export PATH=/bin:/usr/bin
mount -t devtmpfs devtmpfs /dev
exec </dev/console >/dev/console 2>&1
set -e
trap 'echo GUEST_FAILED; poweroff -f' EXIT
mount -t proc proc /proc
mount -t sysfs sysfs /sys
insmod /block.ko
sleep 1
mount -t ext4 /dev/vda /guest
for d in dev proc sys; do mount --bind /$d /guest/$d; done
mount -t tmpfs -o size=512k none /guest/full
ifconfig lo up
echo BOOT $(cat /proc/sys/kernel/random/boot_id)
if [ ! -f /guest/workspace/next ]; then
  chroot /guest /usr/bin/node /workspace/fayo-owner-os-isolation-test.cjs
  chroot /guest /usr/bin/node /workspace/guest.cjs first
  touch /guest/workspace/next
  sync
  reboot -f
else
  chroot /guest /usr/bin/node /workspace/guest.cjs second
  echo GUEST_VERIFIED
  sync
  poweroff -f
fi
INIT
chmod 755 "$ram" "$ram/bin" "$ram/bin/busybox" "$ram/init"
(cd "$ram"; find . -print0 | cpio --quiet --null -o -H newc --owner=0:0 | gzip -1 > "$scratch/initrd")
cp "$(command -v node)" /usr/bin/flock "$root/usr/bin/"
cp "$busybox" "$root/bin/busybox"
chmod 755 "$root/bin" "$root/bin/busybox"
for name in sh cat date env sleep grep ps uname df mkdir stat; do ln -s busybox "$root/bin/$name"; done
mkdir -p "$root/usr/share/zoneinfo/Asia" "$root/etc"; cp /usr/share/zoneinfo/Asia/Shanghai "$root/usr/share/zoneinfo/Asia/"; echo "127.0.0.1 localhost" > "$root/etc/hosts"
while read -r lib; do
  mkdir -p "$root$(dirname "$lib")"
  cp -L "$lib" "$root$lib"
done < <(ldd "$(command -v node)" /usr/bin/flock | awk '/=> \//{print $3} /^\s*\/lib/{print $1}'|sort -u)
cp -L /lib64/ld-linux-x86-64.so.2 "$root/lib64/"
cp "$here"/../scripts/fayo-{operator-authority,owner-os-isolation-test}.cjs "$here/guest.cjs" "$root/workspace/"
chmod 755 "$root" "$root"/{usr,usr/bin,usr/bin/*,workspace,lib*,lib/x86_64-linux-gnu}
chmod 644 "$root"/workspace/*.cjs "$root"/lib/x86_64-linux-gnu/* "$root"/lib64/*
chmod 755 "$root"/lib64/ld-linux-x86-64.so.2
chmod 755 "$root/etc" "$root/usr/share" "$root/usr/share/zoneinfo" "$root/usr/share/zoneinfo/Asia" "$root/proc" "$root/dev" "$root/sys"
chmod 1777 "$root/tmp"
git -C "$repo" archive d6b9211a62ee1adc145f79b592a3efe3508f7364 -- V6_BO ':!V6_BO/docs' ':!V6_BO/tests' | tar -x -C "$root"
truncate -s 512M guest.ext4
mke2fs -q -F -t ext4 -d "$root" guest.ext4
timeout 480 qemu-system-x86_64 -accel tcg -cpu max -smp 2 -m 1536 -nic none -nodefaults \
  -no-user-config -display none -serial stdio -monitor none \
  -kernel "$kernel" -initrd initrd -append 'console=ttyS0 quiet panic=-1 random.trust_cpu=on' \
  -drive file=guest.ext4,format=raw,if=virtio,cache=writeback "${@}" | stdbuf -o0 tr -d '\r' | tee serial.log
test "$(grep '^BOOT ' serial.log|sort -u|wc -l)" = 2
grep -qx GUEST_VERIFIED serial.log
