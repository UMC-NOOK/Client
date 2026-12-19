import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Icon from "../../components/action/Button/Icon";
import close from "../../assets/icons/close.svg";
import TopNavigation from "../../components/navigation/topnavigation/TopNavigation";
import Text  from "../../components/action/Button/Text";
import SectionHeader from "../../components/content/InformationText/SectionHeader";
import LoadingState from "../../components/feedback/LoadingState";
import { usePatchLibraryBookGoal } from "../../hooks/mutations/library/usePatchLibraryBookGoal";

const MAX_GOAL = 9999;

function getRemainingDaysInYear(date = new Date()) {
    const year = date.getFullYear();
    
    const startOfToday = new Date(year, date.getMonth(), date.getDate());
    const endOfToday = new Date(year, 11, 31);
  
    const diffMs = endOfToday.getTime() - startOfToday.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  
    return {
      year,
      remainingDays: diffDays,
    };
  }

export default function LibraryGoalInputPage() {
    const navigate = useNavigate();
    const { year, remainingDays } = getRemainingDaysInYear();

    const [goalCount, setGoalCount] = useState("");
    const { mutate: patchGoal, isPending } = usePatchLibraryBookGoal();

    const handleComplete = () => {
        if (isPending) return;

        const trimmed = goalCount.trim();
        if (!/^\d{1,4}$/.test(trimmed)) return;

        const goal = Number(trimmed);
        if (goal < 1 || goal > MAX_GOAL) return;

        patchGoal(
            { goal },
            {
                onSuccess: () => {
                    navigate("/library");
                },
            },
        );
    };

    if (isPending) {
      return <LoadingState variant="fullscreen" />;
    }

    return(
        <div className="flex flex-col">
            <div className="pt-2">
                <TopNavigation
                    left={
                        <Link
                            to="/library"
                            className="inline-flex text-inherit no-underline outline-none focus-visible:ring-2 focus-visible:ring-gray-40 focus-visible:ring-offset-2 rounded-full"
                        >
                            <Icon size="s">
                                <img src={close} alt="" />
                            </Icon>
                        </Link>
                    }
                    onClickRight={handleComplete}
                    rightPadding="p-0"
                    right={
                        <Text
                            size="18"
                            active={
                                /^\d{1,4}$/.test(goalCount.trim()) &&
                                Number(goalCount) >= 1 &&
                                Number(goalCount) <= MAX_GOAL
                            }
                        >
                            완료
                        </Text>
                    }
                />
            </div>
            <div className="flex flex-col px-1 pt-12 gap-10">
                    <div>
                        <SectionHeader
                            size="20"
                            top={
                                <div>
                                    <div>
                                        올해 몇 권의 책을 읽고 싶은지
                                    </div>
                                    <div>
                                        목표를 설정해주세요.
                                    </div>
                                </div>
                            }
                            bottom={`${year}년은 ${remainingDays}일 남았어요.`}
                        />
                    </div>
                    <div className="flex min-w-0 flex-row items-center gap-3">
                        <div className="flex h-[54px] min-w-0 w-full flex-1 items-center rounded-[8px] bg-gray-17 px-4 py-3">
                            <input
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                maxLength={4}
                                value={goalCount}
                                onChange={(e) =>
                                    setGoalCount(
                                        e.target.value.replace(/\D/g, "").slice(0, 4),
                                    )
                                }
                                placeholder="몇"
                                className="min-w-0 w-full bg-transparent text-label-20-b text-gray-90 outline-none placeholder:text-label-20-b placeholder:text-gray-70"
                            />
                        </div>
                        <div className="text-label-20-b text-gray-80 items-center">
                            권
                        </div>
                    </div> 
            </div>
        </div>
    )
}
