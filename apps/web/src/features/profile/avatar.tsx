import { Check } from "lucide-react";

// 下标是已持久化的编号，新增头像只能追加。
const names = [
  "默认头像",
  "耳机黑猫",
  "狐狸",
  "白兔",
  "水豚",
  "猫头鹰",
  "机器人",
  "终端电脑",
  "神秘程序员",
  "芯片",
  "调试鸭",
  "宇航员",
  "火箭",
  "星球",
  "外星人",
  "流星",
  "火焰",
  "雷云",
  "代码幼苗",
  "章鱼",
  "围巾企鹅",
];

export function Avatar({ id, name }: { id: number; name: string }) {
  if (!Number.isInteger(id) || id < 1 || id >= names.length) {
    return <span aria-hidden="true">{Array.from(name.trim())[0]?.toUpperCase()}</span>;
  }
  return <img className="size-full rounded-[24%]" src={`/avatars/${id}.webp`} alt={names[id]} />;
}

export function AvatarPicker({
  value,
  name,
  onChange,
  disabled,
}: {
  value: number;
  name: string;
  onChange: (id: number) => void;
  disabled: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-2 text-sm font-medium">
        头像 <span className="ml-2 font-normal text-muted-foreground">{names[value]}</span>
      </legend>
      <div className="grid grid-cols-7 gap-2 sm:gap-3">
        {names.map((label, id) => (
          <label key={id} title={label} className="relative aspect-square min-w-0">
            <input
              className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
              type="radio"
              name="avatar"
              aria-label={label}
              checked={id === value}
              onChange={() => onChange(id)}
            />
            <span className="flex size-full items-center justify-center rounded-[24%] bg-primary/10 font-semibold text-primary peer-hover:ring-2 peer-hover:ring-primary/40 peer-checked:ring-2 peer-checked:ring-primary peer-checked:ring-offset-2 peer-checked:ring-offset-background peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ring">
              <Avatar id={id} name={name} />
            </span>
            {id === value && (
              <Check
                aria-hidden="true"
                strokeWidth={3}
                className="absolute -right-1 -bottom-1 size-4 rounded-full bg-primary p-0.5 text-primary-foreground ring-2 ring-background"
              />
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
