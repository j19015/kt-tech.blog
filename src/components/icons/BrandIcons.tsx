import type { SVGProps } from 'react';
import { FaFacebook, FaGithub, FaLinkedin } from 'react-icons/fa';

/**
 * ブランドのアイコン。
 *
 * lucide-react は 1.0 でブランドのアイコン（Github・Facebook・Linkedin）を外した。
 * 呼び出し側を変えずに済むよう、lucide と同じ名前で react-icons を包んで出す。
 * aria-hidden などの属性はそのまま svg に渡す。
 */
type IconProps = SVGProps<SVGSVGElement>;

export const Github = (props: IconProps) => <FaGithub {...props} />;
export const Facebook = (props: IconProps) => <FaFacebook {...props} />;
export const Linkedin = (props: IconProps) => <FaLinkedin {...props} />;
