"""Задания руководителя и описание исправлений."""
import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("milestones", sa.Column("instructions", sa.Text(), nullable=False, server_default=""))
    op.add_column("file_versions", sa.Column("changes", sa.Text(), nullable=False, server_default=""))


def downgrade():
    with op.batch_alter_table("file_versions") as batch:
        batch.drop_column("changes")
    with op.batch_alter_table("milestones") as batch:
        batch.drop_column("instructions")
