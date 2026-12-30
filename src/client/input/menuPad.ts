type MenuPress = 'previous' | 'next' | 'accept' | 'back';
type Pad = { axes: readonly number[]; buttons: readonly { pressed: boolean }[] };

/** Standard gamepad: D-pad or left stick to move the same focus the arrows do. */
export class MenuPad {
  private held: MenuPress[] = [];

  read(pad?: Pad): MenuPress[] {
    const next: MenuPress[] = [];
    const down = (n: number) => pad?.buttons[n]?.pressed;
    const [x = 0, y = 0] = pad?.axes ?? [];
    const axis = Math.abs(x) > Math.abs(y) ? x : y;
    if (down(12) || down(14) || axis < -0.6) next.push('previous');
    else if (down(13) || down(15) || axis > 0.6) next.push('next');
    if (down(0)) next.push('accept');
    if (down(1)) next.push('back');
    const pressed = next.filter((key) => !this.held.includes(key));
    this.held = next;
    return pressed;
  }
}
