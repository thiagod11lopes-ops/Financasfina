import { IconTrash } from "./Icons";
import { useTasks } from "../tasks/TasksContext";

export function TaskAlarmBanner({
  onOpenTasks,
}: {
  /** Sai da aba Início e abre o modal de tarefas. */
  onOpenTasks?: () => void;
}) {
  const { activeAlarms, dismissTaskAlarm, openModal } = useTasks();
  if (activeAlarms.length === 0) return null;

  const openFromAlarm = () => {
    onOpenTasks?.();
    openModal();
  };

  return (
    <div className="task-alarm-stack" role="region" aria-label="Tarefas para hoje">
      {activeAlarms.map((task) => (
        <div key={task.id} className="task-alarm-banner">
          <div className="task-alarm-banner__pulse" aria-hidden />
          <button
            type="button"
            className="task-alarm-banner__content"
            onClick={openFromAlarm}
            aria-label={`Abrir tarefas: ${task.title}`}
          >
            <span className="task-alarm-banner__icon" aria-hidden>
              ⏰
            </span>
            <div className="task-alarm-banner__text">
              <strong>Tarefa para hoje</strong>
              <span>{task.title}</span>
            </div>
          </button>
          <button
            type="button"
            className="task-alarm-banner__dismiss"
            onClick={() => dismissTaskAlarm(task.id)}
            aria-label={`Remover alarme da tarefa ${task.title}`}
            title="Remover alarme"
          >
            <IconTrash aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
