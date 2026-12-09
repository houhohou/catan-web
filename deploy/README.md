# 자동 배포

`main`에 푸시하면 GitHub Actions가 전체 테스트를 실행합니다. 성공하면 GitHub OIDC로 짧게 유지되는 AWS 권한을 받고, Systems Manager로 한 EC2 인스턴스에 배포합니다.

## 보안 경계

- AWS 액세스 키를 GitHub에 저장하지 않습니다.
- GitHub 호스팅 러너만 사용합니다.
- IAM 신뢰 정책은 `houhohou/catan-web`의 `main` 브랜치만 허용합니다.
- 배포 역할은 지정된 인스턴스에서 `AWS-RunShellScript`만 실행합니다.
- EC2의 GitHub 배포 키는 읽기 전용입니다.
- EC2에 로컬 변경이 있으면 배포를 멈춥니다.
- 테스트나 상태 점검이 실패하면 이전 커밋으로 돌아갑니다.

## 한 번만 필요한 설정

1. EC2에 읽기 전용 GitHub 배포 키를 만듭니다.
2. `deploy/github-oidc.yml`을 CloudFormation에 배포합니다.
3. 기능 브랜치를 `main`에 합칩니다.

세부 명령은 작업 안내를 따릅니다.
